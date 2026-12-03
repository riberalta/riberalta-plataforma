import { and, asc, eq, isNotNull } from "drizzle-orm";
// Relativos y con extensión: este módulo lo carga `lib/pruebas-alcance.ts` desde
// node. Ver `lib/inventario.ts`.
import { seleccionarEn, type Alcance } from "../db/alcance.ts";
import { documentosInIngesta } from "../db/schema.ts";
import { exigirId } from "./exigir.ts";
import type { CategoriaMedio } from "../expediente.ts";

/**
 * El expediente de una unidad — task 017.
 *
 * Consulta `ingesta.documentos`, que es una **tabla** y no una vista de
 * `lectura`, así que entra por `seleccionarEn()` y no por `seleccionarDe()`. La
 * diferencia importa: las tablas sí llevan `organizacion_id`, de modo que aquí
 * el aislamiento entre inquilinos se aplica de frente en vez de heredarse.
 *
 * Es la excepción a la regla 2 del proyecto —"toda métrica sale de una vista"—
 * y no la contradice: un expediente no es una métrica. No se suma, no se
 * promedia y no aparece en ninguna cifra financiera.
 */

export type ArchivoDelExpediente = {
  id: string;
  nombre_archivo: string;
  categoria: CategoriaMedio;
  /** `null` solo si el objeto se perdió: la subida siempre la escribe. */
  ruta_storage: string | null;
  /** Nulable en la tabla desde la 005. La subida siempre lo llena. */
  bytes: number | null;
  subido_en: string;
  /** `null` si el usuario que lo subió fue dado de baja (`on delete set null`). */
  subido_por: string | null;
  /**
   * Task 049: URL firmada por la página (una sola llamada para todas), para
   * que la `<img>` no pase por la ruta protegida imagen por imagen. Ausente
   * o `undefined` = usar la ruta de siempre.
   */
  url_firmada?: string;
};

/**
 * Los archivos del expediente de una unidad, en orden de subida.
 *
 * **Filtra por proyecto además de por unidad**, igual que todas las consultas de
 * unidad y por la misma razón: un `supervisor` alcanza todos los proyectos de su
 * organización, así que sin el filtro de proyecto el expediente de una unidad de
 * B se podría pintar bajo el encabezado de A.
 *
 * El `isNotNull(categoria)` no es defensivo: `ingesta.documentos` guarda también
 * los Excel de la carga histórica, que no pertenecen a ningún expediente. Sin
 * él, el expediente de una unidad mostraría el archivo del que salió el
 * proyecto entero.
 */
export async function expedienteDeUnidad(
  alcance: Alcance,
  proyectoId: string,
  unidadVentaId: string,
): Promise<ArchivoDelExpediente[]> {
  const filas = await seleccionarEn(
    alcance,
    documentosInIngesta,
    and(
      eq(documentosInIngesta.proyectoId, proyectoId),
      eq(documentosInIngesta.unidadVentaId, unidadVentaId),
      isNotNull(documentosInIngesta.categoria),
    ),
  ).orderBy(asc(documentosInIngesta.subidoEn));

  return filas.map((fila) => ({
    id: exigirId(fila.id, "documentos.id"),
    nombre_archivo: fila.nombreArchivo,
    // El `check` de la 014 garantiza que si hay unidad hay categoría, y el
    // `isNotNull` de arriba ya las filtró. El cast dice eso, no lo supone.
    categoria: fila.categoria as CategoriaMedio,
    ruta_storage: fila.rutaStorage,
    bytes: fila.bytes,
    subido_en: fila.subidoEn,
    subido_por: fila.subidoPor,
  }));
}

/**
 * Un archivo del expediente, o `null`. Para la ruta de descarga.
 *
 * Pide **las tres cosas** —proyecto, unidad y documento— y no solo el id del
 * documento. Con el id bastaría para encontrarlo, pero entonces la ruta
 * `/proyectos/A/inventario/<unidad-de-A>/archivo/<documento-de-B>` entregaría el
 * archivo de B. El `Alcance` impediría que fuera de otra organización; esto
 * impide que sea de otra unidad.
 */
export async function archivoDelExpediente(
  alcance: Alcance,
  proyectoId: string,
  unidadVentaId: string,
  documentoId: string,
): Promise<ArchivoDelExpediente | null> {
  const [fila] = await seleccionarEn(
    alcance,
    documentosInIngesta,
    and(
      eq(documentosInIngesta.id, documentoId),
      eq(documentosInIngesta.proyectoId, proyectoId),
      eq(documentosInIngesta.unidadVentaId, unidadVentaId),
      isNotNull(documentosInIngesta.categoria),
    ),
  );

  if (!fila) return null;

  return {
    id: exigirId(fila.id, "documentos.id"),
    nombre_archivo: fila.nombreArchivo,
    categoria: fila.categoria as CategoriaMedio,
    ruta_storage: fila.rutaStorage,
    bytes: fila.bytes,
    subido_en: fila.subidoEn,
    subido_por: fila.subidoPor,
  };
}
