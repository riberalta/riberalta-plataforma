import { and, eq, isNotNull } from "drizzle-orm";
import { seleccionarEn, type Alcance } from "../db/alcance.ts";
import { unidadesVentaInCanonico } from "../db/schema.ts";

/** Posición de una unidad sobre la foto del mosaico, en % del ancho y alto. */
export type PosicionEnMosaico = { x: number; y: number };

/**
 * Las posiciones de las unidades sobre la foto del mosaico (migración 043),
 * por `unidad_venta_id`. Solo las que tienen posición; pasa por la frontera
 * (`seleccionarEn`) como cualquier lectura de `canonico`. No es dinero: son
 * coordenadas de dibujo.
 */
export async function posicionesDelMosaico(
  alcance: Alcance,
  proyectoId: string,
): Promise<Record<string, PosicionEnMosaico>> {
  const filas = await seleccionarEn(
    alcance,
    unidadesVentaInCanonico,
    and(eq(unidadesVentaInCanonico.proyectoId, proyectoId), isNotNull(unidadesVentaInCanonico.mosaicoX)),
  );
  const posiciones: Record<string, PosicionEnMosaico> = {};
  for (const f of filas) {
    if (f.mosaicoX === null || f.mosaicoY === null) continue;
    posiciones[f.id] = { x: Number(f.mosaicoX), y: Number(f.mosaicoY) };
  }
  return posiciones;
}
