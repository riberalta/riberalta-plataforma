/**
 * Subida directa del navegador a Storage — task 060 (hallazgo del 13-oct).
 *
 * Vercel corta el cuerpo de una Server Action en 4.5 MB. Los contratos
 * escaneados de Águilas pesan 4–4.5 MB y el PDF de Uso de Suelo 5.7 MB:
 * mandarlos dentro del `FormData` de la acción falla antes de llegar al
 * servidor (eso fue "No se pudo cargar la zona de carga", sin digest). Por eso
 * el archivo ya NO viaja por la acción:
 *
 *   1. El navegador pide a `prepararSubida()` (Server Action chica) una URL
 *      firmada de subida: ahí se valida sesión, rol, alcance, tipo y tamaño,
 *      y el servidor decide el `documentoId` y la `ruta` (solo ids, nunca el
 *      nombre del usuario).
 *   2. El navegador sube el archivo directo a Storage con esa firma
 *      (`uploadToSignedUrl`), sin pasar por Vercel.
 *   3. El formulario manda a la acción de siempre los campos `subida_*` en
 *      vez del archivo; la acción comprueba que la ruta es exactamente la que
 *      ella misma habría calculado y que el objeto existe, y escribe la fila
 *      y la liga.
 *
 * Este módulo es lo compartido entre los dos lados: los nombres de los
 * campos y su lectura. Puro, sin `server-only`.
 */

export const BUCKET_DOCUMENTOS = "expedientes";

/** Los campos ocultos con los que el formulario describe un archivo ya subido. */
export const CAMPOS_SUBIDA = {
  id: "subida_id",
  ruta: "subida_ruta",
  tipo: "subida_tipo",
  bytes: "subida_bytes",
  nombre: "subida_nombre",
} as const;

export type Subida = {
  documentoId: string;
  ruta: string;
  tipo: string;
  bytes: number;
  nombre: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Lee los campos `subida_*` de un `FormData`; null si no vienen completos. */
export function leerSubida(datos: FormData): Subida | null {
  const id = datos.get(CAMPOS_SUBIDA.id);
  const ruta = datos.get(CAMPOS_SUBIDA.ruta);
  const tipo = datos.get(CAMPOS_SUBIDA.tipo);
  const bytes = Number(datos.get(CAMPOS_SUBIDA.bytes));
  const nombre = datos.get(CAMPOS_SUBIDA.nombre);
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (typeof ruta !== "string" || typeof tipo !== "string" || typeof nombre !== "string") return null;
  if (!Number.isInteger(bytes) || bytes <= 0) return null;
  return { documentoId: id, ruta, tipo, bytes, nombre };
}

/** Lo que el navegador agrega al formulario después de subir. */
export function camposDeSubida(subida: Subida): Record<string, string> {
  return {
    [CAMPOS_SUBIDA.id]: subida.documentoId,
    [CAMPOS_SUBIDA.ruta]: subida.ruta,
    [CAMPOS_SUBIDA.tipo]: subida.tipo,
    [CAMPOS_SUBIDA.bytes]: String(subida.bytes),
    [CAMPOS_SUBIDA.nombre]: subida.nombre,
  };
}

/**
 * A dónde va el archivo: al expediente de una unidad, al proyecto (licencia,
 * contrato de obra) o a la carga libre de documentos (task 062), que decide
 * el formato por la extensión del nombre y no por el MIME del navegador.
 */
export type DestinoDeSubida =
  | { destino: "expediente"; proyectoId: string; unidadVentaId: string; categoria: string }
  | { destino: "proyecto"; proyectoId: string }
  | { destino: "documento_libre"; proyectoId: string; nombre: string };

/**
 * `tipoContenido`: el MIME con el que el navegador debe subir el objeto,
 * cuando lo decide el servidor (carga libre: un `.docx` o un `.csv` llegan con
 * tipos distintos según el sistema, y el bucket tiene lista blanca).
 */
export type PreparacionDeSubida =
  | { ok: true; documentoId: string; ruta: string; token: string; tipoContenido?: string }
  | { ok: false; mensaje: string };
