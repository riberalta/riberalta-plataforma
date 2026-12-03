import { and, desc, eq, isNull } from "drizzle-orm";
// Relativos y con extensión: este módulo lo carga `lib/pruebas-alcance.ts`
// desde node. Ver `lib/inventario.ts`.
import { seleccionarEn, type Alcance } from "../db/alcance.ts";
import { documentosInIngesta } from "../db/schema.ts";
import { ligaDeMetadata, type Liga } from "../documentos.ts";
import { exigirId } from "./exigir.ts";

/**
 * Los documentos de proyecto — task 060: el PDF de una licencia o de un
 * contrato de obra. `unidad_venta_id` y `categoria` nulos a propósito (son
 * del proyecto, no de una unidad); la liga va en `metadata`.
 *
 * Por la puerta (`seleccionarEn`), que filtra organización y proyecto. Los
 * archivos de la ingesta (Excel) también tienen unidad nula: se distinguen
 * porque **su metadata no trae liga** — `ligaDeMetadata()` devuelve null y la
 * lista los deja fuera.
 */
export type DocumentoDeProyecto = {
  id: string;
  nombre_archivo: string;
  /** `null` solo si el objeto se perdió: la subida siempre la escribe. */
  ruta_storage: string | null;
  bytes: number | null;
  tipo: string;
  liga: Liga;
  liga_id: string;
  subido_en: string;
  subido_por: string | null;
};

function aDocumento(fila: typeof documentosInIngesta.$inferSelect): DocumentoDeProyecto | null {
  const liga = ligaDeMetadata(fila.metadata);
  if (!liga) return null;
  return {
    id: exigirId(fila.id, "documentos.id"),
    nombre_archivo: fila.nombreArchivo,
    ruta_storage: fila.rutaStorage,
    bytes: fila.bytes,
    tipo: fila.tipo,
    liga: liga.liga,
    liga_id: liga.liga_id,
    subido_en: fila.subidoEn,
    subido_por: fila.subidoPor,
  };
}

/** Los documentos de proyecto, del más reciente al más viejo. */
export async function documentosDeProyecto(alcance: Alcance, proyectoId: string): Promise<DocumentoDeProyecto[]> {
  const filas = await seleccionarEn(
    alcance,
    documentosInIngesta,
    and(
      eq(documentosInIngesta.proyectoId, proyectoId),
      isNull(documentosInIngesta.unidadVentaId),
      isNull(documentosInIngesta.categoria),
    ),
  ).orderBy(desc(documentosInIngesta.subidoEn));

  return filas.map(aDocumento).filter((d): d is DocumentoDeProyecto => d !== null);
}

/**
 * Un documento de proyecto por id, **del proyecto que se pide**: con el id
 * bastaría para encontrar la fila, y entonces `/proyectos/A/documento/<doc-de-B>`
 * entregaría el archivo de B dentro de la misma organización.
 */
export async function documentoDeProyecto(
  alcance: Alcance,
  proyectoId: string,
  documentoId: string,
): Promise<DocumentoDeProyecto | null> {
  const [fila] = await seleccionarEn(
    alcance,
    documentosInIngesta,
    and(
      eq(documentosInIngesta.id, documentoId),
      eq(documentosInIngesta.proyectoId, proyectoId),
      isNull(documentosInIngesta.unidadVentaId),
      isNull(documentosInIngesta.categoria),
    ),
  );
  return fila ? aDocumento(fila) : null;
}
