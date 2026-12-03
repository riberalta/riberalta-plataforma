/**
 * Las reglas de los documentos de proyecto — task 060.
 *
 * Un documento de proyecto es un archivo de `ingesta.documentos` **sin unidad
 * ni categoría** (el check de la 014 exige "las dos o ninguna"), ligado por
 * `metadata.liga` a una licencia o a un contrato de obra, cuya fila apunta de
 * regreso por `documento_id` (migración 046). Es distinto del expediente de
 * unidad (`lib/expediente.ts`) y de los archivos de la ingesta (`lib/carga.ts`).
 *
 * Lógica pura, sin conexión ni `next/headers`: la comparten las Server
 * Actions, la ruta de descarga y las tarjetas. Se prueba con
 * `lib/pruebas-documentos.ts`.
 */

export const LIGAS = ["licencia", "contrato_obra"] as const;
export type Liga = (typeof LIGAS)[number];

export function esLiga(valor: string): valor is Liga {
  return (LIGAS as readonly string[]).includes(valor);
}

/** `ingesta.tipo_documento` que le corresponde a cada liga (valores de la 005). */
export const TIPO_INGESTA_POR_LIGA: Record<Liga, "pdf_licencia" | "pdf_contrato"> = {
  licencia: "pdf_licencia",
  contrato_obra: "pdf_contrato",
};

export const ETIQUETA_LIGA: Record<Liga, string> = {
  licencia: "Licencia",
  contrato_obra: "Contrato de obra",
};

/**
 * 50 MB, el mismo número que el bucket `expedientes` y que `TAMANIO_MAX` del
 * expediente: los documentos de proyecto viven en el mismo bucket.
 */
export const TAMANIO_MAX_DOCUMENTO = 52_428_800;

/**
 * Lista blanca. PDF para contratos y licencias; imagen para la licencia
 * fotografiada con el celular. Blanca y no negra por la misma razón que en el
 * expediente.
 */
const EXTENSION_POR_TIPO: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const TIPOS_PERMITIDOS_DOCUMENTO: readonly string[] = Object.keys(EXTENSION_POR_TIPO);

export type ValidacionDocumento = { ok: true } | { ok: false; mensaje: string };

export function validarDocumentoDeProyecto(tipo: string, bytes: number): ValidacionDocumento {
  if (!EXTENSION_POR_TIPO[tipo]) {
    return { ok: false, mensaje: "Solo se aceptan PDF o imágenes (JPG, PNG, WebP)." };
  }
  if (bytes <= 0) return { ok: false, mensaje: "El archivo está vacío." };
  if (bytes > TAMANIO_MAX_DOCUMENTO) {
    return { ok: false, mensaje: `El archivo pesa ${Math.round(bytes / 1_048_576)} MB y el máximo son 50 MB.` };
  }
  return { ok: true };
}

/**
 * Dónde vive en el bucket `expedientes`: `{proyecto}/proyecto/{uuid}.ext`.
 * Solo ids del servidor, nunca el nombre que mandó el usuario (puede traer el
 * nombre de un comprador o un folio); igual que `rutaDeStorage()`.
 */
export function rutaDeStorageDeProyecto(proyectoId: string, documentoId: string, tipo: string): string {
  const extension = EXTENSION_POR_TIPO[tipo] ?? "bin";
  return `${proyectoId}/proyecto/${documentoId}.${extension}`;
}

/** ¿Es un documento de proyecto, por su ruta? (La unidad tiene `{p}/{u}/`, la ingesta `{p}/{doc}.xlsx`.) */
export function esRutaDeProyecto(rutaStorage: string | null): boolean {
  return /^[0-9a-f-]{36}\/proyecto\/[0-9a-f-]{36}\.[a-z0-9]+$/i.test(rutaStorage ?? "");
}

export type MetadataDeDocumentoDeProyecto = { liga: Liga; liga_id: string; origen: "carga" | "formulario" };

/** Lee `metadata` con cuidado: es jsonb y puede traer cualquier cosa. */
export function ligaDeMetadata(metadata: unknown): { liga: Liga; liga_id: string } | null {
  if (!metadata || typeof metadata !== "object") return null;
  const m = metadata as Record<string, unknown>;
  const liga = typeof m.liga === "string" && esLiga(m.liga) ? m.liga : null;
  const ligaId = typeof m.liga_id === "string" ? m.liga_id : null;
  return liga && ligaId ? { liga, liga_id: ligaId } : null;
}
