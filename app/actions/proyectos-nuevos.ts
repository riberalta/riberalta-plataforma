"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { insertarEn } from "@/lib/db/alcance";
import { documentosInIngesta } from "@/lib/db/schema";
import { indexarCifras } from "@/lib/documentos-libres/candado-cifras";
import { esSha256, FORMATOS_LIBRES, rutaDeDocumentoLibre, validarArchivoLibre } from "@/lib/documentos-libres/formatos";
import { ModeloNoDisponible, pedirJsonAlModelo, textoConPaginas } from "@/lib/documentos-libres/modelo";
import { textoGuardadoOLeido } from "@/lib/documentos-libres/procesar";
import { DocumentoIlegible } from "@/lib/documentos-libres/texto";
import { nombreSeguro } from "@/lib/expediente";
import { todosUuid } from "@/lib/ids";
import { puedeAdministrar, organizacionPermiteEditar } from "@/lib/permisos";
import { CAMPOS_FICHA, esCampoFicha, normalizarValor } from "@/lib/proyectos-nuevos/ficha";
import {
  citaEnDocumento,
  instruccionDeFicha,
  propuestasDeDocumento,
  valorRespaldado,
  type PropuestaDeCampo,
} from "@/lib/proyectos-nuevos/lectura";
import {
  ESTATUS_DE_ALTA,
  esTipoProyecto,
  MAX_NOMBRE_PROYECTO,
  validarCambioDeEstatus,
} from "@/lib/proyectos-nuevos/pipeline";
import { textoDeDocumento } from "@/lib/queries/documentos-libres";
import { documentoDuplicado } from "@/lib/queries/ingesta";
import {
  cambiarEstatus,
  crearProyecto,
  documentoDelProyecto,
  estatusDeProyecto,
  registrarFicha,
  SinPermiso,
  type DatoDeFicha,
} from "@/lib/queries/proyectos-nuevos";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { BUCKET_DOCUMENTOS, leerSubida } from "@/lib/subida-directa";
import { crearClienteServicio } from "@/lib/supabase/server";
import { requiereSesion } from "@/lib/usuario";

/**
 * Alta de proyectos, pipeline y ficha — task 065.
 *
 * Nada de lo que propone el modelo llega a `canonico` sin que una persona lo
 * marque y confirme (`aplicarLecturaDeFicha`), y ahí el servidor vuelve a
 * pasar cada valor por el candado: el navegador puede mandar cualquier cosa.
 */

export type ResultadoSimple = { ok: true; mensaje?: string } | { ok: false; mensaje: string };

function fallo(contexto: string, error: unknown): { ok: false; mensaje: string } {
  if (error instanceof SinPermiso) return { ok: false, mensaje: error.message };
  console.error(`[proyectos-nuevos] ${contexto}`, error);
  return { ok: false, mensaje: "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos." };
}

async function proyectoDelAlcance(alcance: Awaited<ReturnType<typeof requiereSesion>>["alcance"], proyectoId: string) {
  if (!todosUuid(proyectoId)) return null;
  const proyectos = await proyectosVisibles(alcance);
  return proyectos.find((p) => p.id === proyectoId) ?? null;
}

// -----------------------------------------------------------------------------
// Alta
// -----------------------------------------------------------------------------

/** Formulario de "Nuevo proyecto". Los campos de ficha llegan como `ficha_<campo>`; vacío = no se sabe. */
export async function crearProyectoNuevo(_previo: ResultadoSimple | null, datos: FormData): Promise<ResultadoSimple> {
  const { alcance } = await requiereSesion();
  if (!puedeAdministrar(alcance.rolOrganizacion)) {
    return { ok: false, mensaje: "Solo la dirección (owner o admin) da de alta proyectos." };
  }

  const nombre = String(datos.get("nombre") ?? "").trim();
  const tipo = String(datos.get("tipo") ?? "");
  const estatus = String(datos.get("estatus") ?? "");
  const ubicacion = String(datos.get("ubicacion") ?? "").trim();
  const motivo = String(datos.get("motivo") ?? "").trim();

  if (nombre === "") return { ok: false, mensaje: "Ponle nombre al proyecto." };
  if (nombre.length > MAX_NOMBRE_PROYECTO) return { ok: false, mensaje: `El nombre es de máximo ${MAX_NOMBRE_PROYECTO} caracteres.` };
  if (!esTipoProyecto(tipo)) return { ok: false, mensaje: "Elige el tipo de proyecto." };
  if (!(ESTATUS_DE_ALTA as readonly string[]).includes(estatus)) return { ok: false, mensaje: "Elige si es prospecto o proyecto activo." };
  if (ubicacion.length > 300 || motivo.length > 1000) return { ok: false, mensaje: "La ubicación o la nota son demasiado largas." };

  const ficha: DatoDeFicha[] = [];
  for (const definicion of CAMPOS_FICHA) {
    const crudo = String(datos.get(`ficha_${definicion.campo}`) ?? "");
    if (crudo.trim() === "") continue;
    const normalizado = normalizarValor(definicion.campo, crudo);
    if (!normalizado.ok) return { ok: false, mensaje: normalizado.mensaje };
    ficha.push({ campo: definicion.campo, valor: normalizado.valor, origen: "manual", documentoId: null, pagina: null, cita: null });
  }

  let proyectoId: string;
  try {
    proyectoId = await crearProyecto(alcance, {
      nombre,
      tipo,
      estatus: estatus as (typeof ESTATUS_DE_ALTA)[number],
      ubicacion: ubicacion === "" ? null : ubicacion,
      motivo: motivo === "" ? null : motivo,
      ficha,
    });
  } catch (error) {
    return fallo("crear proyecto", error);
  }
  revalidatePath("/proyectos");
  // El alcance de esta petición no conoce el proyecto nuevo; la página de la
  // ficha lo resuelve en una petición nueva.
  redirect(`/proyectos/${proyectoId}/ficha?nuevo=1`);
}

// -----------------------------------------------------------------------------
// Estatus
// -----------------------------------------------------------------------------

export async function cambiarEstatusProyecto(_previo: ResultadoSimple | null, datos: FormData): Promise<ResultadoSimple> {
  const { alcance } = await requiereSesion();
  if (!puedeAdministrar(alcance.rolOrganizacion)) {
    return { ok: false, mensaje: "Solo la dirección (owner o admin) cambia el estatus de un proyecto." };
  }
  const proyectoId = String(datos.get("proyectoId") ?? "");
  const proyecto = await proyectoDelAlcance(alcance, proyectoId);
  if (!proyecto) return { ok: false, mensaje: "Ese proyecto no existe o está fuera de los proyectos que alcanzas." };

  const actual = await estatusDeProyecto(alcance, proyectoId);
  if (!actual) return { ok: false, mensaje: "Ese proyecto no existe." };
  const cambio = validarCambioDeEstatus(actual.estatus, String(datos.get("estatus") ?? ""), String(datos.get("motivo") ?? ""));
  if (!cambio.ok) return cambio;

  try {
    const hecho = await cambiarEstatus(alcance, proyectoId, actual.estatus, cambio.a, cambio.motivo);
    if (!hecho) return { ok: false, mensaje: "Alguien más cambió el estatus mientras tanto. Recarga la página." };
  } catch (error) {
    return fallo(`cambiar estatus de ${proyectoId}`, error);
  }
  revalidatePath("/proyectos");
  revalidatePath(`/proyectos/${proyectoId}/ficha`);
  return { ok: true, mensaje: "Estatus actualizado." };
}

// -----------------------------------------------------------------------------
// Ficha a mano
// -----------------------------------------------------------------------------

export async function guardarDatoDeFicha(_previo: ResultadoSimple | null, datos: FormData): Promise<ResultadoSimple> {
  const { alcance } = await requiereSesion();
  if (!organizacionPermiteEditar(alcance.rolOrganizacion)) return { ok: false, mensaje: "Tu rol es de solo lectura." };
  const proyectoId = String(datos.get("proyectoId") ?? "");
  const campo = String(datos.get("campo") ?? "");
  if (!(await proyectoDelAlcance(alcance, proyectoId))) return { ok: false, mensaje: "Ese proyecto no existe." };
  if (!esCampoFicha(campo)) return { ok: false, mensaje: "Ese dato no es de la ficha." };
  // Borrar = insertar un renglón con valor null (append-only: la historia queda).
  const borrar = datos.get("borrar") === "si";
  const normalizado = borrar ? ({ ok: true, valor: null } as const) : normalizarValor(campo, String(datos.get("valor") ?? ""));
  if (!normalizado.ok) return normalizado;
  try {
    await registrarFicha(alcance, proyectoId, [
      { campo, valor: normalizado.valor, origen: "manual", documentoId: null, pagina: null, cita: null },
    ]);
  } catch (error) {
    return fallo(`guardar ${campo} en ${proyectoId}`, error);
  }
  revalidatePath(`/proyectos/${proyectoId}/ficha`);
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Documentos que alimentan la ficha
// -----------------------------------------------------------------------------

export type ResultadoRegistroFicha =
  | { ok: true; documentoId: string; nombreArchivo: string; reusado: boolean }
  | { ok: false; mensaje: string };

async function borrarObjeto(ruta: string): Promise<void> {
  const supabase = await crearClienteServicio();
  const { error } = await supabase.storage.from(BUCKET_DOCUMENTOS).remove([ruta]);
  if (error) console.error(`[proyectos-nuevos] no se pudo borrar ${ruta}`, error);
}

/**
 * Paso 3 de la subida directa (`lib/subida-directa.ts`, destino
 * `documento_libre`): el archivo ya está en Storage. Se registra como
 * documento del proyecto con `metadata.origen = 'ficha'` y **sin corrida**:
 * la ficha no pasa por `aplicar_corrida`, se confirma campo por campo.
 */
export async function registrarDocumentoDeFicha(datos: FormData): Promise<ResultadoRegistroFicha> {
  const { perfil: usuario, alcance } = await requiereSesion();
  if (!organizacionPermiteEditar(alcance.rolOrganizacion)) return { ok: false, mensaje: "Tu rol es de solo lectura." };

  const proyectoId = String(datos.get("proyectoId") ?? "");
  const hash = String(datos.get("subida_hash") ?? "");
  const subida = leerSubida(datos);
  if (!subida || !esSha256(hash)) return { ok: false, mensaje: "No llegó el archivo. Vuelve a intentarlo." };
  if (!(await proyectoDelAlcance(alcance, proyectoId))) {
    return { ok: false, mensaje: "Ese proyecto no existe o está fuera de los proyectos que alcanzas." };
  }

  const validacion = validarArchivoLibre(subida.nombre, subida.bytes);
  if (!validacion.ok) return validacion;
  const ruta = rutaDeDocumentoLibre(proyectoId, subida.documentoId, validacion.extension);
  if (subida.ruta !== ruta) return { ok: false, mensaje: "La subida no corresponde a este proyecto." };

  const supabase = await crearClienteServicio();
  const { data: existe, error: errorExiste } = await supabase.storage.from(BUCKET_DOCUMENTOS).exists(ruta);
  if (errorExiste || !existe) return { ok: false, mensaje: "El archivo no terminó de subir. Vuelve a intentarlo." };

  // El mismo archivo ya está en ESTE proyecto (por Carga, por Subir documento
  // o por la ficha): se lee ese, no se duplica.
  const previo = await documentoDuplicado(alcance, hash);
  if (previo) {
    if (previo.documentoId !== subida.documentoId) await borrarObjeto(ruta);
    if (previo.proyectoId !== proyectoId) {
      return { ok: false, mensaje: `Ese archivo ya está en otro proyecto de la organización (${previo.nombreArchivo}).` };
    }
    return { ok: true, documentoId: previo.documentoId, nombreArchivo: previo.nombreArchivo, reusado: true };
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
      modulo: null,
      unidadVentaId: null,
      categoria: null,
      metadata: { origen: "ficha" },
    });
  } catch (error) {
    await borrarObjeto(ruta);
    const e = error as { cause?: { code?: string } };
    if (e?.cause?.code === "23505") {
      return { ok: false, mensaje: "Ese archivo ya está en un proyecto de la organización que no alcanzas." };
    }
    return fallo(`registrar documento de ficha ${subida.documentoId}`, error);
  }
  revalidatePath(`/proyectos/${proyectoId}/ficha`);
  return { ok: true, documentoId: subida.documentoId, nombreArchivo: nombreSeguro(subida.nombre), reusado: false };
}

export type ResultadoLectura =
  | { ok: true; documentoId: string; nombreArchivo: string; resumen: string; propuestas: PropuestaDeCampo[] }
  | { ok: false; mensaje: string };

async function bytesDe(rutaStorage: string): Promise<Uint8Array> {
  const supabase = await crearClienteServicio();
  const { data, error } = await supabase.storage.from(BUCKET_DOCUMENTOS).download(rutaStorage);
  if (error || !data) throw new DocumentoIlegible(`No se pudo descargar el archivo: ${error?.message ?? "sin detalle"}`);
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * Lee UN documento y propone datos de la ficha. No escribe en `canonico`:
 * devuelve la propuesta y la pantalla la muestra. El texto sí se guarda
 * (`ingesta.documento_texto`) para no volver a pagar la transcripción.
 */
export async function leerDocumentoParaFicha(proyectoId: string, documentoId: string): Promise<ResultadoLectura> {
  const { alcance } = await requiereSesion();
  if (!organizacionPermiteEditar(alcance.rolOrganizacion)) return { ok: false, mensaje: "Tu rol es de solo lectura." };
  const proyecto = await proyectoDelAlcance(alcance, proyectoId);
  if (!proyecto || !todosUuid(documentoId)) return { ok: false, mensaje: "Ese documento no existe." };
  const documento = await documentoDelProyecto(alcance, proyectoId, documentoId);
  if (!documento?.rutaStorage) return { ok: false, mensaje: "Ese documento no existe o no tiene archivo." };

  try {
    const { paginas } = await textoGuardadoOLeido(
      alcance,
      proyectoId,
      documentoId,
      () => bytesDe(documento.rutaStorage!),
      documento.nombreArchivo,
    );
    if (paginas.length === 0) return { ok: false, mensaje: "El documento no tiene texto legible." };
    const { crudo } = await pedirJsonAlModelo(instruccionDeFicha(proyecto.nombre), textoConPaginas(paginas));
    const indice = indexarCifras(paginas.map((p) => p.texto).join("\n"));
    const { resumen, propuestas } = propuestasDeDocumento(crudo, {
      documentoId,
      nombreArchivo: documento.nombreArchivo,
      indice,
    });
    return { ok: true, documentoId, nombreArchivo: documento.nombreArchivo, resumen, propuestas };
  } catch (error) {
    if (error instanceof DocumentoIlegible || error instanceof ModeloNoDisponible) return { ok: false, mensaje: error.message };
    console.error(`[proyectos-nuevos] leer ${documentoId}`, error);
    return { ok: false, mensaje: "No se pudo leer el documento. Vuelve a intentarlo." };
  }
}

export type SeleccionDeFicha = {
  readonly campo: string;
  readonly valor: string;
  /** Si viene, la persona eligió la lectura de ese documento. */
  readonly documentoId: string | null;
  readonly pagina: number | null;
  readonly cita: string | null;
};

/**
 * Confirma lo marcado en la pantalla. Por cada valor, el servidor vuelve a
 * comprobarlo contra el texto guardado de su documento: si aparece, queda con
 * origen `documento` y su cita; si no (la persona lo corrigió, o aceptó una
 * duda), queda como `manual` — lo afirma la persona, no el documento.
 */
export async function aplicarLecturaDeFicha(proyectoId: string, seleccion: readonly SeleccionDeFicha[]): Promise<ResultadoSimple> {
  const { alcance } = await requiereSesion();
  if (!organizacionPermiteEditar(alcance.rolOrganizacion)) return { ok: false, mensaje: "Tu rol es de solo lectura." };
  if (!(await proyectoDelAlcance(alcance, proyectoId))) return { ok: false, mensaje: "Ese proyecto no existe." };
  if (!Array.isArray(seleccion) || seleccion.length === 0) return { ok: false, mensaje: "No marcaste ningún dato." };
  if (seleccion.length > CAMPOS_FICHA.length) return { ok: false, mensaje: "Demasiados datos." };

  const indices = new Map<string, ReturnType<typeof indexarCifras> | null>();
  const datos: DatoDeFicha[] = [];
  const vistos = new Set<string>();
  let degradados = 0;
  for (const s of seleccion) {
    if (!esCampoFicha(String(s?.campo))) return { ok: false, mensaje: "Uno de los datos no es de la ficha." };
    if (vistos.has(s.campo)) return { ok: false, mensaje: "Un dato venía repetido." };
    vistos.add(s.campo);
    const normalizado = normalizarValor(s.campo, String(s.valor ?? ""));
    if (!normalizado.ok) return normalizado;

    let documentoId: string | null = null;
    let origen: DatoDeFicha["origen"] = "manual";
    if (s.documentoId && todosUuid(s.documentoId)) {
      if (!indices.has(s.documentoId)) {
        const doc = await documentoDelProyecto(alcance, proyectoId, s.documentoId);
        const paginas = doc ? await textoDeDocumento(alcance, proyectoId, s.documentoId) : [];
        indices.set(s.documentoId, doc ? indexarCifras(paginas.map((p) => p.texto).join("\n")) : null);
      }
      const indice = indices.get(s.documentoId);
      if (indice === null || indice === undefined) return { ok: false, mensaje: "Uno de los documentos no es de este proyecto." };
      const cita = typeof s.cita === "string" ? s.cita.slice(0, 400) : null;
      // Review del 065: el documento solo se cita si el valor se respalda
      // contra SU texto (mismo candado que la propuesta). Si no, lo afirma la
      // persona: `manual`, sin documento, página ni cita — la cita y la página
      // las manda el navegador y no se toman por buenas.
      if (valorRespaldado(s.campo, normalizado.valor, cita, indice)) {
        origen = "documento";
        documentoId = s.documentoId;
        const pagina = typeof s.pagina === "number" && Number.isInteger(s.pagina) && s.pagina >= 1 ? s.pagina : null;
        datos.push({
          campo: s.campo,
          valor: normalizado.valor,
          origen,
          documentoId,
          pagina,
          cita: citaEnDocumento(cita, indice) ? cita : null,
        });
        continue;
      }
      degradados += 1;
    }
    datos.push({ campo: s.campo, valor: normalizado.valor, origen, documentoId: null, pagina: null, cita: null });
  }

  try {
    const escritos = await registrarFicha(alcance, proyectoId, datos);
    revalidatePath(`/proyectos/${proyectoId}/ficha`);
    return {
      ok: true,
      mensaje:
        `${escritos} dato(s) guardados en la ficha.` +
        (degradados > 0 ? ` ${degradados} quedaron como captura manual porque el valor no aparece tal cual en el documento.` : ""),
    };
  } catch (error) {
    return fallo(`aplicar lectura de ficha en ${proyectoId}`, error);
  }
}
