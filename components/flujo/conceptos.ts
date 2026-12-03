import { serieN, type Serie } from "@/lib/graficas/series";
import type { MovimientoDeFlujo } from "@/lib/queries/lectura";

/**
 * Los siete conceptos de `lectura.v_flujo_mensual` (migración 009), como se
 * leen en pantalla — compartidos por la tabla y la gráfica de `/flujo` para
 * que un concepto no se llame de dos maneras en la misma página.
 *
 * Es presentación, no dato de negocio: si la vista gana un concepto y este
 * mapa no se actualiza, se ve el valor crudo en vez de romperse la pantalla
 * (mismo criterio que `lib/etiquetas.ts`).
 *
 * El orden del arreglo es el orden de las series en la gráfica y en la
 * leyenda: primero lo que entra (cobranza, capital, préstamo), después lo
 * que sale y los movimientos internos. Un `Set` o un `Record` no garantizan
 * orden; por eso es un arreglo.
 */
export type ConceptoDeFlujo = {
  clave: string;
  etiqueta: string;
  /**
   * Serie de color del tema (`--color-chart-N`), fija por concepto para que
   * la cobranza se vea del mismo color en todos los proyectos y en todos los
   * meses, aparezcan o no los demás conceptos. Asignación:
   *   1 aportación de capital · 2 egreso operativo · 3 disposición de
   *   préstamo · 4 pago de préstamo · 5 cobranza · 6 retorno de capital ·
   *   7 traspaso interno.
   */
  serie: Serie;
};

export const CONCEPTOS_DE_FLUJO: readonly ConceptoDeFlujo[] = [
  { clave: "cobranza", etiqueta: "Cobranza", serie: 5 },
  { clave: "aportacion_capital", etiqueta: "Aportación de capital", serie: 1 },
  { clave: "prestamo_disposicion", etiqueta: "Disposición de préstamo", serie: 3 },
  { clave: "egreso_operativo", etiqueta: "Egreso operativo", serie: 2 },
  { clave: "retorno_capital", etiqueta: "Retorno de capital", serie: 6 },
  { clave: "prestamo_pago", etiqueta: "Pago de préstamo", serie: 4 },
  { clave: "traspaso_interno", etiqueta: "Traspaso interno", serie: 7 },
];

const POR_CLAVE = new Map(CONCEPTOS_DE_FLUJO.map((c) => [c.clave, c]));

/** La etiqueta de un concepto, o la clave cruda si la vista trae uno nuevo. */
export function etiquetaConcepto(clave: string): string {
  return POR_CLAVE.get(clave)?.etiqueta ?? clave;
}

/** El concepto completo (etiqueta y serie), o `undefined` si no está en el mapa. */
export function conceptoDeFlujo(clave: string): ConceptoDeFlujo | undefined {
  return POR_CLAVE.get(clave);
}

export type SerieDeFlujo = { clave: string; etiqueta: string; serie: Serie };

/**
 * Los conceptos que sí aparecen en los datos, en el orden fijo de
 * `CONCEPTOS_DE_FLUJO`. Un proyecto sin préstamos no lleva dos series vacías.
 * Un concepto que la vista traiga y el mapa no conozca se agrega al final con
 * la siguiente serie libre y su clave cruda, en vez de desaparecer. Lo usan la
 * gráfica y la tabla de `/flujo` (task 044), para que las dos tengan las
 * mismas columnas en el mismo orden y color.
 */
export function seriesPresentes(movimientos: readonly MovimientoDeFlujo[]): SerieDeFlujo[] {
  const presentes = new Set(movimientos.map((m) => m.concepto));
  const conocidas = CONCEPTOS_DE_FLUJO.filter((c) => presentes.has(c.clave));
  const desconocidas = [...presentes]
    .filter((clave) => !CONCEPTOS_DE_FLUJO.some((c) => c.clave === clave))
    .sort()
    .map((clave, k) => ({
      clave,
      etiqueta: clave,
      serie: serieN(CONCEPTOS_DE_FLUJO.length + k),
    }));
  return [...conocidas, ...desconocidas];
}
