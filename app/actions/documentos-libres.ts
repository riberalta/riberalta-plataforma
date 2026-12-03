"use server";

import { revalidatePath } from "next/cache";
import { exigirRolQueEscribe, insertarEn } from "@/lib/db/alcance";
import { corridasInIngesta, documentosInIngesta } from "@/lib/db/schema";
import { aplicarCorrecciones, decisionesDelFormulario, valoresDelFormulario } from "@/lib/documentos-libres/correcciones";
import { validarExtraccion } from "@/lib/documentos-libres/esquemas";
import {
  esSha256,
  esTipoElegible,
  FORMATOS_LIBRES,
  MODULO_POR_TIPO,
  rutaDeDocumentoLibre,
  validarArchivoLibre,
} from "@/lib/documentos-libres/formatos";
import { escribirInterpretacion, reclamarParaCorregir, reinterpretar, soltarCorreccion } from "@/lib/documentos-libres/procesar";
import { nombreSeguro } from "@/lib/expediente";
import { todosUuid } from "@/lib/ids";
import { dispararProcesamiento } from "@/lib/ingesta/disparar";
import { organizacionPermiteEditar } from "@/lib/permisos";
import { documentoLibre } from "@/lib/queries/documentos-libres";
import { corridaPorId, documentoDuplicado } from "@/lib/queries/ingesta";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { BUCKET_DOCUMENTOS, leerSubida } from "@/lib/subida-directa";
import { crearClienteServicio } from "@/lib/supabase/server";
import { requiereSesion } from "@/lib/usuario";

/**
 * Carga libre de documentos — task 062.
 *
 * `registrarDocumentoLibre()` es el paso 3 de la subida directa
 * (`lib/subida-directa.ts`): el archivo ya está en Storage; aquí se comprueba
 * que la ruta es la que este servidor habría calculado y que el objeto
 * existe, se escribe el documento y una corrida en modo `documento`, y se
 * dispara la lectura. Nada llega a `canonico`.
 *
 * `guardarCorreccionesDocumento()` re-interpreta con lo que el usuario
 * corrigió o decidió, sin volver a llamar al modelo.
 *
 * Aplicar y descartar son las acciones de siempre (`promoverCorrida`,
 * `descartarCorrida` en `app/actions/ingesta.ts`): `aplicar_corrida` ya sabe
 * los destinos nuevos (migración 047) y bloquea mientras quede un renglón
 * `propuesto`.
 */

export type ResultadoRegistro =
  | { ok: true; corridaId: string; duplicado: false; releida: boolean }
  | { ok: true; corridaId: string | null; duplicado: true; nombreArchivo: string }
  | { ok: false; mensaje: string };

function fallo(contexto: string, error: unknown): { ok: false; mensaje: string } {
  console.error(`[documentos-libres] ${contexto}`, error);
  return { ok: false, mensaje: "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos." };
}

function esViolacionDeHash(error: unknown): boolean {
  const e = error as { message?: string; cause?: { message?: string; code?: string } };
  if (e?.cause?.code === "23505") return true;
  return /documentos_hash_uk|duplicate key/i.test(`${e?.message ?? ""} ${e?.cause?.message ?? ""}`);
}

async function borrarObjeto(ruta: string): Promise<void> {
  const supabase = await crearClienteServicio();
  const { error } = await supabase.storage.from(BUCKET_DOCUMENTOS).remove([ruta]);
  if (error) console.error(`[documentos-libres] no se pudo borrar ${ruta}`, error);
}

async function nuevaCorrida(
  alcance: Awaited<ReturnType<typeof requiereSesion>>["alcance"],
  proyectoId: string,
  documentoId: string,
): Promise<string> {
  const corridaId = crypto.randomUUID();
  await insertarEn(alcance, corridasInIngesta, proyectoId, {
    id: corridaId,
    documentoId,
    estado: "pendiente",
    modo: "documento",
  });
  dispararProcesamiento(corridaId);
  return corridaId;
}

export async function registrarDocumentoLibre(
  _previo: ResultadoRegistro | null,
  datos: FormData,
): Promise<ResultadoRegistro> {
  const { perfil: usuario, alcance } = await requiereSesion();
  if (!organizacionPermiteEditar(alcance.rolOrganizacion)) {
    return { ok: false, mensaje: "Tu rol es de solo lectura." };
  }
  exigirRolQueEscribe(alcance);

  const proyectoId = String(datos.get("proyectoId") ?? "");
  const tipoElegido = String(datos.get("tipoElegido") ?? "auto");
  const hash = String(datos.get("subida_hash") ?? "");
  const subida = leerSubida(datos);

  if (!todosUuid(proyectoId)) return { ok: false, mensaje: "Ese proyecto no existe." };
  if (!esTipoElegible(tipoElegido)) return { ok: false, mensaje: "Ese tipo de documento no existe." };
  if (!subida || !esSha256(hash)) return { ok: false, mensaje: "No llegó el archivo. Vuelve a intentarlo." };

  const proyectos = await proyectosVisibles(alcance);
  if (!proyectos.some((p) => p.id === proyectoId)) {
    return { ok: false, mensaje: "Ese proyecto no existe o está fuera de los proyectos que alcanzas." };
  }

  const validacion = validarArchivoLibre(subida.nombre, subida.bytes);
  if (!validacion.ok) return { ok: false, mensaje: validacion.mensaje };
  const ruta = rutaDeDocumentoLibre(proyectoId, subida.documentoId, validacion.extension);
  if (subida.ruta !== ruta) return { ok: false, mensaje: "La subida no corresponde a este proyecto." };

  const supabase = await crearClienteServicio();
  const { data: existe, error: errorExiste } = await supabase.storage.from(BUCKET_DOCUMENTOS).exists(ruta);
  if (errorExiste || !existe) return { ok: false, mensaje: "El archivo no terminó de subir. Vuelve a intentarlo." };

  // --- Mismo archivo otra vez -------------------------------------------------
  // Si su lectura anterior se descartó o falló, se vuelve a leer el MISMO
  // documento (el texto ya guardado no se vuelve a pagar). Si no, se manda a
  // la lectura que ya existe.
  const previo = await documentoDuplicado(alcance, hash);
  if (previo) {
    // Review del 062: si es la MISMA subida reenviada (mismo id), el objeto
    // es el del documento ya registrado: no se borra.
    if (previo.documentoId !== subida.documentoId) await borrarObjeto(ruta);
    const anterior = previo.corridaId ? await corridaPorId(alcance, previo.proyectoId, previo.corridaId) : null;
    const libre = previo.proyectoId === proyectoId ? await documentoLibre(alcance, proyectoId, previo.documentoId) : null;
    // Se vuelve a leer si la lectura anterior se descartó o falló, o si el
    // documento se quedó sin corrida (falló el paso de crearla).
    const sinLectura = !anterior || anterior.estado === "rechazada" || anterior.estado === "error";
    if (libre && sinLectura) {
      try {
        const corridaId = await nuevaCorrida(alcance, proyectoId, previo.documentoId);
        revalidatePath(`/proyectos/${proyectoId}/carga`);
        return { ok: true, corridaId, duplicado: false, releida: true };
      } catch (error) {
        return fallo(`releer ${previo.documentoId}`, error);
      }
    }
    return { ok: true, duplicado: true, corridaId: previo.corridaId, nombreArchivo: previo.nombreArchivo };
  }

  try {
    await insertarEn(alcance, documentosInIngesta, proyectoId, {
      id: subida.documentoId,
      tipo: FORMATOS_LIBRES[validacion.extension].tipo,
      nombreArchivo: nombreSeguro(subida.nombre),
      rutaStorage: ruta,
      hashSha256: hash,
      bytes: subida.bytes,
      subidoPor: usuario.id,
      modulo: MODULO_POR_TIPO[tipoElegido],
      unidadVentaId: null,
      categoria: null,
      metadata: { origen: "documento_libre", tipo_elegido: tipoElegido },
    });
  } catch (error) {
    await borrarObjeto(ruta);
    if (esViolacionDeHash(error)) {
      return { ok: true, duplicado: true, corridaId: null, nombreArchivo: subida.nombre };
    }
    return fallo(`insertar el documento ${subida.documentoId}`, error);
  }

  try {
    const corridaId = await nuevaCorrida(alcance, proyectoId, subida.documentoId);
    revalidatePath(`/proyectos/${proyectoId}/carga`);
    return { ok: true, corridaId, duplicado: false, releida: false };
  } catch (error) {
    // El documento queda sin corrida, igual que en `subirDocumento()`: sin
    // puerta de borrado, es un renglón huérfano, no un hecho.
    return fallo(`crear la corrida del documento ${subida.documentoId}`, error);
  }
}

export type ResultadoCorreccion = { ok: true } | { ok: false; mensaje: string };

export async function guardarCorreccionesDocumento(
  proyectoId: string,
  corridaId: string,
  datos: FormData,
): Promise<ResultadoCorreccion> {
  const { alcance } = await requiereSesion();
  if (!organizacionPermiteEditar(alcance.rolOrganizacion)) return { ok: false, mensaje: "Tu rol es de solo lectura." };
  exigirRolQueEscribe(alcance);
  if (!todosUuid(proyectoId, corridaId)) return { ok: false, mensaje: "Esa lectura no existe." };

  const corrida = await corridaPorId(alcance, proyectoId, corridaId);
  if (!corrida || corrida.modo !== "documento") return { ok: false, mensaje: "Esa lectura no existe." };
  if (corrida.estado !== "en_revision") {
    return { ok: false, mensaje: "Esa lectura ya no está en revisión; no se corrige." };
  }

  const guardada = corrida.interpretacion as { extraccion?: unknown } | null;
  let extraccion;
  try {
    extraccion = validarExtraccion(guardada?.extraccion);
  } catch (error) {
    return fallo(`leer la interpretación de ${corridaId}`, error);
  }

  const corregida = aplicarCorrecciones(extraccion, valoresDelFormulario(datos));
  if (!corregida.ok) return corregida;
  const decisiones = decisionesDelFormulario(datos);
  if (!decisiones.ok) return decisiones;

  if (!(await reclamarParaCorregir(alcance, corridaId))) {
    return { ok: false, mensaje: "La lectura cambió de estado mientras la corregías. Recarga la página." };
  }
  try {
    const resultado = await reinterpretar(alcance, proyectoId, corrida.documentoId, corregida.extraccion, decisiones.decisiones);
    await escribirInterpretacion(alcance, proyectoId, corridaId, resultado);
  } catch (error) {
    await soltarCorreccion(alcance, corridaId).catch((e) => console.error("[documentos-libres] soltar", e));
    return fallo(`guardar correcciones de ${corridaId}`, error);
  }

  revalidatePath(`/proyectos/${proyectoId}/carga/${corridaId}`);
  return { ok: true };
}
