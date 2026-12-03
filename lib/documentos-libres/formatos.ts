/**
 * Qué archivos acepta la carga libre de documentos — task 062 §3.7.
 *
 * Lógica pura, sin conexión: la usan la Server Action que firma la subida, la
 * que registra el documento y la tarjeta (para el `accept` del input).
 *
 * Se decide por **extensión**, no por el MIME del navegador (mismo criterio
 * que `lib/ingesta/formato.ts`): para un `.csv` o un `.docx` el navegador
 * manda tipos distintos según el sistema. El servidor elige el MIME con el que
 * se guarda el objeto, y es el que el bucket `expedientes` tiene en su lista
 * blanca (`db/storage/crear_bucket.sh`).
 *
 * Fuera a propósito: `.doc` (Word 97, binario: no hay lector confiable; se
 * pide guardarlo como `.docx` o PDF) y `.heic` (los modelos de lectura no lo
 * aceptan; el iPhone ya convierte a JPG al compartir).
 */

export const FORMATOS_LIBRES = {
  pdf: { mime: "application/pdf", tipo: "pdf_contrato", lectura: "ocr" },
  jpg: { mime: "image/jpeg", tipo: "imagen", lectura: "ocr" },
  jpeg: { mime: "image/jpeg", tipo: "imagen", lectura: "ocr" },
  png: { mime: "image/png", tipo: "imagen", lectura: "ocr" },
  webp: { mime: "image/webp", tipo: "imagen", lectura: "ocr" },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    tipo: "word",
    lectura: "docx",
  },
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    tipo: "excel",
    lectura: "hoja",
  },
  xls: { mime: "application/vnd.ms-excel", tipo: "excel", lectura: "hoja" },
  csv: { mime: "text/csv", tipo: "otro", lectura: "hoja" },
  txt: { mime: "text/plain", tipo: "otro", lectura: "texto" },
} as const;

export type ExtensionLibre = keyof typeof FORMATOS_LIBRES;
export type LecturaLibre = (typeof FORMATOS_LIBRES)[ExtensionLibre]["lectura"];

/** 50 MB: el límite del bucket `expedientes`, igual que `TAMANIO_MAX_DOCUMENTO`. */
export const TAMANIO_MAX_LIBRE = 52_428_800;

/** Para el `accept` del input. */
export const ACEPTA_LIBRE = Object.keys(FORMATOS_LIBRES)
  .map((e) => `.${e}`)
  .join(",");

export function extensionLibre(nombre: string): ExtensionLibre | null {
  const coincidencia = /\.([a-z0-9]+)$/i.exec(nombre.trim());
  const extension = coincidencia?.[1]?.toLowerCase();
  return extension && extension in FORMATOS_LIBRES ? (extension as ExtensionLibre) : null;
}

export type ValidacionLibre =
  | { ok: true; extension: ExtensionLibre }
  | { ok: false; mensaje: string };

export function validarArchivoLibre(nombre: string, bytes: number): ValidacionLibre {
  const extension = extensionLibre(nombre);
  if (!extension) {
    const doc = /\.doc$/i.test(nombre.trim());
    return {
      ok: false,
      mensaje: doc
        ? "Los .doc antiguos no se pueden leer. Guárdalo como .docx o PDF y súbelo otra vez."
        : "Ese formato no se acepta. Sube un PDF, una foto (JPG, PNG, WebP), un Word (.docx), un Excel o un CSV.",
    };
  }
  if (!Number.isInteger(bytes) || bytes <= 0) return { ok: false, mensaje: "El archivo está vacío." };
  if (bytes > TAMANIO_MAX_LIBRE) {
    return { ok: false, mensaje: `El archivo pesa ${Math.round(bytes / 1_048_576)} MB y el máximo son 50 MB.` };
  }
  return { ok: true, extension };
}

/**
 * `{proyecto}/proyecto/{uuid}.ext` en el bucket `expedientes`: la misma forma
 * que un documento de proyecto (task 060), así la ruta de descarga y el visor
 * (`/proyectos/[p]/documento/[d]?ver=1`) lo sirven sin otra puerta. Solo ids
 * del servidor, nunca el nombre del usuario.
 */
export function rutaDeDocumentoLibre(proyectoId: string, documentoId: string, extension: ExtensionLibre): string {
  return `${proyectoId}/proyecto/${documentoId}.${extension}`;
}

/** Lo que el usuario puede fijar al subir. `auto` = que el agente lo detecte. */
export const TIPOS_ELEGIBLES = ["auto", "venta", "obra", "terreno"] as const;
export type TipoElegible = (typeof TIPOS_ELEGIBLES)[number];

export function esTipoElegible(valor: string): valor is TipoElegible {
  return (TIPOS_ELEGIBLES as readonly string[]).includes(valor);
}

/** `ingesta.documentos.modulo` según lo elegido (check de la 030). */
export const MODULO_POR_TIPO: Record<TipoElegible, "cobranza" | "contratos" | "terreno" | null> = {
  auto: null,
  venta: "cobranza",
  obra: "contratos",
  terreno: "terreno",
};

const SHA256 = /^[0-9a-f]{64}$/;
export function esSha256(valor: string): boolean {
  return SHA256.test(valor);
}
