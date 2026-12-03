"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { actualizarEn, exigirRolQueEscribe, insertarEn, seleccionarEn } from "@/lib/db/alcance";
import { contratosObraInCanonico, documentosInIngesta, licenciasInCanonico } from "@/lib/db/schema";
import {
  rutaDeStorageDeProyecto,
  TIPO_INGESTA_POR_LIGA,
  validarDocumentoDeProyecto,
  type Liga,
  type MetadataDeDocumentoDeProyecto,
} from "@/lib/documentos";
import { nombreSeguro } from "@/lib/expediente";
import { todosUuid } from "@/lib/ids";
import { proyectosVisibles, usuariosDeLaOrganizacion } from "@/lib/queries/tenancy";
import { leerSubida, type Subida } from "@/lib/subida-directa";
import { crearClienteServicio } from "@/lib/supabase/server";
import { requiereSesion } from "@/lib/usuario";

/**
 * Documentos de proyecto — task 060: el PDF (o foto) de una licencia y el de
 * un contrato de obra, desde la zona de carga o desde `/licencias`.
 *
 * Mismo patrón que `subirAlExpediente()` (task 017): validar tipo × tamaño en
 * el servidor → subir a Storage con uuid del servidor → insertar la fila por
 * la puerta → si la fila falla, borrar el objeto. Y una cosa más: **ligar**
 * (`licencias.documento_id` / `contratos_obra.documento_id`, migración 046),
 * también por la puerta (`actualizarEn`), y si ligar falla, deshacer los dos
 * pasos anteriores.
 *
 * El contrato de venta no pasa por aquí: va al expediente de la unidad con
 * `subirAlExpediente()` tal cual (categoría `documento`).
 *
 * Quién: `exigirRolQueEscribe` dentro de las puertas (editor/admin/owner). El
 * inversionista no sube.
 */

const BUCKET = "expedientes";

export type ResultadoDocumento = { ok: true } | { ok: false; mensaje: string };

function fallo(contexto: string, error: unknown): ResultadoDocumento {
  console.error(`[documentos] ${contexto}`, error);
  return { ok: false, mensaje: "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos." };
}

function comoTexto(valor: FormDataEntryValue | null): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio ? limpio : null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** `null` si viene vacío, `false` si no es una fecha ISO real. */
function comoFecha(valor: FormDataEntryValue | null): string | null | false {
  const texto = comoTexto(valor);
  if (texto === null) return null;
  if (!ISO.test(texto)) return false;
  const [a, m, d] = texto.split("-").map(Number);
  const f = new Date(Date.UTC(a!, m! - 1, d!));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m! - 1 && f.getUTCDate() === d ? texto : false;
}

const LARGO_MAX_TEXTO = 2000;
const ESTATUS_LICENCIA = new Set(["no_iniciado", "en_tramite", "vigente", "por_vencer", "vencida", "no_aplica"]);
type EstatusLicencia = "no_iniciado" | "en_tramite" | "vigente" | "por_vencer" | "vencida" | "no_aplica";

/**
 * Lo que llega del formulario: o el archivo mismo (formularios chicos, scripts)
 * o los campos `subida_*` de un objeto que el navegador ya subió directo a
 * Storage (`lib/subida-directa.ts`; es el camino normal desde el 13-oct:
 * Vercel corta el cuerpo de una acción en 4.5 MB). Un `File` vacío (input sin
 * elegir) cuenta como "no hay".
 */
type ArchivoEntrante = { fuente: "formulario"; archivo: File } | { fuente: "subida"; subida: Subida };

function archivoDe(datos: FormData): ArchivoEntrante | null {
  const subida = leerSubida(datos);
  if (subida) return { fuente: "subida", subida };
  const archivo = datos.get("archivo");
  return archivo instanceof File && archivo.size > 0 ? { fuente: "formulario", archivo } : null;
}

function tipoYBytes(entrante: ArchivoEntrante): { tipo: string; bytes: number } {
  return entrante.fuente === "subida"
    ? { tipo: entrante.subida.tipo, bytes: entrante.subida.bytes }
    : { tipo: entrante.archivo.type, bytes: entrante.archivo.size };
}

/**
 * Sube el objeto y escribe la fila de `ingesta.documentos`. Devuelve el id o
 * el mensaje de error. Si la fila falla, el objeto se borra.
 */
async function guardarDocumento(
  alcance: Parameters<typeof insertarEn>[0],
  usuarioId: string,
  proyectoId: string,
  liga: Liga,
  ligaId: string,
  origen: MetadataDeDocumentoDeProyecto["origen"],
  entrante: ArchivoEntrante,
): Promise<{ ok: true; documentoId: string; ruta: string } | { ok: false; mensaje: string }> {
  const { tipo, bytes } = tipoYBytes(entrante);
  const validacion = validarDocumentoDeProyecto(tipo, bytes);
  if (!validacion.ok) return { ok: false, mensaje: validacion.mensaje };

  const supabase = await crearClienteServicio();
  let documentoId: string;
  let ruta: string;
  let nombre: string;

  if (entrante.fuente === "subida") {
    // Ya está en Storage. Se comprueba que la ruta es EXACTAMENTE la que
    // este servidor habría calculado para este proyecto, id y tipo (así el
    // formulario no puede apuntar a un objeto de otro proyecto) y que el
    // objeto existe (la firma pudo caducar o la subida fallar a medias).
    const { subida } = entrante;
    documentoId = subida.documentoId;
    ruta = rutaDeStorageDeProyecto(proyectoId, documentoId, subida.tipo);
    nombre = subida.nombre;
    if (subida.ruta !== ruta) return { ok: false, mensaje: "La subida no corresponde a este proyecto." };
    const { data: existe, error: errorExiste } = await supabase.storage.from(BUCKET).exists(ruta);
    if (errorExiste || !existe) return { ok: false, mensaje: "El archivo no terminó de subir. Vuelve a intentarlo." };
  } else {
    const { archivo } = entrante;
    documentoId = crypto.randomUUID();
    ruta = rutaDeStorageDeProyecto(proyectoId, documentoId, archivo.type);
    nombre = archivo.name;
    const { error: errorSubida } = await supabase.storage
      .from(BUCKET)
      .upload(ruta, archivo, { contentType: archivo.type, upsert: false });
    if (errorSubida) return { ok: false, mensaje: `No se pudo subir: ${errorSubida.message}` };
  }

  const metadata: MetadataDeDocumentoDeProyecto = { liga, liga_id: ligaId, origen };
  try {
    await insertarEn(alcance, documentosInIngesta, proyectoId, {
      id: documentoId,
      unidadVentaId: null,
      categoria: null,
      tipo: TIPO_INGESTA_POR_LIGA[liga],
      nombreArchivo: nombreSeguro(nombre),
      rutaStorage: ruta,
      bytes,
      subidoPor: usuarioId,
      // Sin hash: mismo motivo que el expediente (la misma licencia puede
      // documentar dos proyectos; el índice único por hash es de la ingesta).
      metadata,
    });
  } catch (error) {
    const { error: errorBorrado } = await supabase.storage.from(BUCKET).remove([ruta]);
    if (errorBorrado) console.error(`[documentos] no se pudo borrar ${ruta} tras fallar la fila`, errorBorrado);
    console.error(`[documentos] insertar el documento ${documentoId}`, error);
    return { ok: false, mensaje: "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos." };
  }
  return { ok: true, documentoId, ruta };
}

/** Deshace `guardarDocumento()` cuando la liga falla: objeto y fila. */
async function deshacerDocumento(alcance: Parameters<typeof actualizarEn>[0], documentoId: string, ruta: string): Promise<void> {
  // Primero la fila, luego el objeto (code review del 060, M3): si la fila no
  // se puede marcar, el objeto se queda para que el enlace no dé 502. La fila
  // se marca sin liga en vez de borrarse: `documentos` es el ancla de
  // trazabilidad (005). Sin liga, la lista de documentos no la muestra.
  try {
    await actualizarEn(alcance, documentosInIngesta, { metadata: { liga: null, deshecho: true } }, eq(documentosInIngesta.id, documentoId));
  } catch (error) {
    console.error(`[documentos] deshacer: no se pudo marcar la fila ${documentoId}`, error);
    return;
  }
  const supabase = await crearClienteServicio();
  const { error } = await supabase.storage.from(BUCKET).remove([ruta]);
  if (error) console.error(`[documentos] deshacer: no se pudo borrar ${ruta}`, error);
}

async function proyectoAlcanzable(alcance: Parameters<typeof insertarEn>[0], proyectoId: string): Promise<boolean> {
  const proyectos = await proyectosVisibles(alcance);
  return proyectos.some((p) => p.id === proyectoId);
}

/**
 * Licencia: crea una nueva (campos del formulario) o toma una existente
 * (`licenciaId`), y si viene archivo lo sube y lo liga. Sirve a las dos
 * puertas que pidió Alex: el formulario de `/licencias` (archivo opcional) y
 * la tarjeta de la zona de carga (archivo obligatorio; lo exige la tarjeta,
 * no esta acción, para que el formulario pueda capturar sin PDF).
 */
export async function guardarLicencia(
  _previo: ResultadoDocumento | null,
  datos: FormData,
): Promise<ResultadoDocumento> {
  const { perfil: usuario, alcance } = await requiereSesion();
  // Antes de subir un byte: un `viewer` que llame la acción a mano no debe
  // dejar un objeto de 50 MB en Storage para que se lo borren después.
  exigirRolQueEscribe(alcance);

  const proyectoId = comoTexto(datos.get("proyectoId")) ?? "";
  const licenciaIdPedida = comoTexto(datos.get("licenciaId"));
  const origen = comoTexto(datos.get("origen")) === "carga" ? "carga" : "formulario";
  const archivo = archivoDe(datos);

  if (!todosUuid(proyectoId) || (licenciaIdPedida !== null && !todosUuid(licenciaIdPedida))) {
    return { ok: false, mensaje: "Ese proyecto o esa licencia no existen." };
  }
  if (!(await proyectoAlcanzable(alcance, proyectoId))) {
    return { ok: false, mensaje: "Ese proyecto no existe o está fuera de los proyectos que alcanzas." };
  }
  if (archivo) {
    const { tipo, bytes } = tipoYBytes(archivo);
    const validacion = validarDocumentoDeProyecto(tipo, bytes);
    if (!validacion.ok) return { ok: false, mensaje: validacion.mensaje };
  }

  let licenciaId: string;
  if (licenciaIdPedida) {
    const [licencia] = await seleccionarEn(
      alcance,
      licenciasInCanonico,
      and(eq(licenciasInCanonico.id, licenciaIdPedida), eq(licenciasInCanonico.proyectoId, proyectoId)),
    );
    if (!licencia) return { ok: false, mensaje: "Esa licencia no existe en este proyecto." };
    if (!archivo) return { ok: false, mensaje: "Elige el archivo de la licencia." };
    licenciaId = licencia.id;
  } else {
    const nombre = comoTexto(datos.get("nombre"));
    if (!nombre) return { ok: false, mensaje: "Falta el nombre de la licencia o permiso." };
    const largos = [nombre, comoTexto(datos.get("dependencia")), comoTexto(datos.get("folio")), comoTexto(datos.get("nota"))];
    if (largos.some((t) => t !== null && t.length > LARGO_MAX_TEXTO)) {
      return { ok: false, mensaje: `Cada texto cabe en ${LARGO_MAX_TEXTO} caracteres.` };
    }
    const estatus = comoTexto(datos.get("estatus")) ?? "no_iniciado";
    if (!ESTATUS_LICENCIA.has(estatus)) return { ok: false, mensaje: "Ese estatus no existe." };
    const fechaSolicitud = comoFecha(datos.get("fecha_solicitud"));
    const fechaObtencion = comoFecha(datos.get("fecha_obtencion"));
    const fechaVencimiento = comoFecha(datos.get("fecha_vencimiento"));
    if (fechaSolicitud === false || fechaObtencion === false || fechaVencimiento === false) {
      return { ok: false, mensaje: "Alguna fecha no es válida." };
    }
    const responsableId = comoTexto(datos.get("responsable_id"));
    if (responsableId !== null) {
      // La FK a `usuarios` no distingue organización: se verifica aquí que
      // sea un usuario activo de la nuestra (code review del 060, M1).
      if (!todosUuid(responsableId)) return { ok: false, mensaje: "Ese responsable no existe." };
      const usuarios = await usuariosDeLaOrganizacion(alcance);
      if (!usuarios.some((u) => u.id === responsableId && u.activo)) {
        return { ok: false, mensaje: "Ese responsable no es un usuario activo de tu organización." };
      }
    }
    const recordatorio = Number(comoTexto(datos.get("recordatorio_dias")) ?? "30");
    if (!Number.isInteger(recordatorio) || recordatorio < 0 || recordatorio > 365) {
      return { ok: false, mensaje: "El recordatorio es un número de días entre 0 y 365." };
    }

    try {
      const [creada] = await insertarEn(alcance, licenciasInCanonico, proyectoId, {
        nombre,
        dependencia: comoTexto(datos.get("dependencia")),
        folio: comoTexto(datos.get("folio")),
        estatus: estatus as EstatusLicencia,
        fechaSolicitud,
        fechaObtencion,
        fechaVencimiento,
        responsableId,
        recordatorioDias: recordatorio,
        costo: null,
        nota: comoTexto(datos.get("nota")),
      });
      licenciaId = String(creada!.id);
    } catch (error) {
      return fallo(`crear licencia en ${proyectoId}`, error);
    }
  }

  if (archivo) {
    const guardado = await guardarDocumento(alcance, usuario.id, proyectoId, "licencia", licenciaId, origen, archivo);
    if (!guardado.ok) {
      // La licencia nueva ya existe; si el usuario reenvía el formulario en
      // modo "nueva", la duplica (code review del 060, M2). Se le dice dónde
      // completar en vez de dejarlo adivinar.
      revalidatePath(`/proyectos/${proyectoId}/licencias`);
      return licenciaIdPedida
        ? guardado
        : { ok: false, mensaje: `${guardado.mensaje} La licencia quedó guardada sin archivo: súbelo desde Licencias › "Subir PDF".` };
    }
    try {
      const ligadas = await actualizarEn(
        alcance,
        licenciasInCanonico,
        { documentoId: guardado.documentoId },
        and(eq(licenciasInCanonico.id, licenciaId), eq(licenciasInCanonico.proyectoId, proyectoId)),
      );
      if (ligadas.length !== 1) throw new Error("la licencia no se ligó");
    } catch (error) {
      await deshacerDocumento(alcance, guardado.documentoId, guardado.ruta);
      console.error(`[documentos] ligar documento a licencia ${licenciaId}`, error);
      revalidatePath(`/proyectos/${proyectoId}/licencias`);
      const mensaje = "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos.";
      return licenciaIdPedida
        ? { ok: false, mensaje }
        : { ok: false, mensaje: `${mensaje} La licencia quedó guardada sin archivo: súbelo desde Licencias › "Subir PDF".` };
    }
  }

  revalidatePath(`/proyectos/${proyectoId}/licencias`);
  revalidatePath(`/proyectos/${proyectoId}/carga`);
  return { ok: true };
}

/**
 * Contrato de obra: liga el PDF a un contrato que ya existe (se captura en
 * Obra, con su contratista, partida y monto). El PDF es el soporte, no la
 * fuente: aquí no se lee nada del archivo.
 *
 * `contratos_obra` es bitemporal para las órdenes de cambio (monto, fechas);
 * colgarle el PDF no cambia el hecho contratado, así que se actualiza en la
 * versión vigente en vez de abrir otra.
 */
export async function ligarDocumentoAContratoDeObra(
  _previo: ResultadoDocumento | null,
  datos: FormData,
): Promise<ResultadoDocumento> {
  const { perfil: usuario, alcance } = await requiereSesion();
  exigirRolQueEscribe(alcance);

  const proyectoId = comoTexto(datos.get("proyectoId")) ?? "";
  const contratoId = comoTexto(datos.get("contratoId")) ?? "";
  const origen = comoTexto(datos.get("origen")) === "formulario" ? "formulario" : "carga";
  const archivo = archivoDe(datos);

  if (!todosUuid(proyectoId, contratoId)) return { ok: false, mensaje: "Ese proyecto o ese contrato no existen." };
  if (!archivo) return { ok: false, mensaje: "Elige el archivo del contrato." };
  if (!(await proyectoAlcanzable(alcance, proyectoId))) {
    return { ok: false, mensaje: "Ese proyecto no existe o está fuera de los proyectos que alcanzas." };
  }

  const [contrato] = await seleccionarEn(
    alcance,
    contratosObraInCanonico,
    and(
      eq(contratosObraInCanonico.id, contratoId),
      eq(contratosObraInCanonico.proyectoId, proyectoId),
      isNull(contratosObraInCanonico.conocidoHasta),
      isNull(contratosObraInCanonico.vigenteHasta),
    ),
  );
  if (!contrato) return { ok: false, mensaje: "Ese contrato no existe en este proyecto o ya no está vigente." };

  const guardado = await guardarDocumento(alcance, usuario.id, proyectoId, "contrato_obra", contratoId, origen, archivo);
  if (!guardado.ok) return guardado;

  try {
    const ligados = await actualizarEn(
      alcance,
      contratosObraInCanonico,
      { documentoId: guardado.documentoId },
      and(eq(contratosObraInCanonico.id, contratoId), eq(contratosObraInCanonico.proyectoId, proyectoId)),
    );
    if (ligados.length !== 1) throw new Error("el contrato no se ligó");
  } catch (error) {
    await deshacerDocumento(alcance, guardado.documentoId, guardado.ruta);
    return fallo(`ligar documento a contrato ${contratoId}`, error);
  }

  revalidatePath(`/proyectos/${proyectoId}/obra`);
  revalidatePath(`/proyectos/${proyectoId}/carga`);
  return { ok: true };
}
