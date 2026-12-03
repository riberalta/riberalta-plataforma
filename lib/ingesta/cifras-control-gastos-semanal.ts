/**
 * Cifras de control de `gastos_semanal_v1` — task 040 Fase B.
 *
 * El formato semanal no trae `Avance de Egresos` (la compuerta del archivo
 * general); trae `Flujo Mensual`, un pivote de `Total Pago` por
 * partida/subpartida/mes que el propio Excel del cliente arma desde el
 * conglomerado. La cifra de control es la columna `Total` de la fila
 * `GRAN TOTAL`. Verificado a mano el 18-sep-2026 contra el archivo de muestra:
 * cero desviaciones sobre los 44 renglones.
 *
 * Lógica pura sobre el `Libro` ya leído — a diferencia de
 * `cifras-control-modelo-financiero-ai.ts`, no hay fórmulas que seguir: un
 * archivo guardado por Excel trae los valores cacheados.
 */

import type { Celda, Libro } from "./libro.ts";
import { decimalDeCelda } from "./libro.ts";

export const HOJA_FLUJO_MENSUAL = "Flujo Mensual";
const FILAS_A_BUSCAR_ENCABEZADO = 10;

export class FlujoMensualInvalido extends Error {}

export type CifrasControlSemanal = {
  /** `Total` de la fila `GRAN TOTAL`. */
  readonly egresosTotales: string;
  /** `Total` por `partida|subpartida`, sin las filas de subtotal (`Total <partida>`). */
  readonly porSubpartida: ReadonlyMap<string, string>;
};

function texto(celda: Celda | undefined): string | null {
  if (celda === null || celda === undefined) return null;
  const t = String(celda).trim();
  return t === "" ? null : t;
}

export function llaveSubpartida(partida: string, subpartida: string): string {
  return `${partida}|${subpartida}`;
}

export function extraerCifrasControlSemanal(libro: Libro): CifrasControlSemanal {
  const hoja = libro.hojas.find((h) => h.nombre === HOJA_FLUJO_MENSUAL);
  if (!hoja) throw new FlujoMensualInvalido(`Falta la hoja "${HOJA_FLUJO_MENSUAL}".`);

  const filaEncabezado = hoja.filas
    .slice(0, FILAS_A_BUSCAR_ENCABEZADO)
    .findIndex((fila) => fila.some((c) => texto(c) === "Partida Presupuestal"));
  if (filaEncabezado < 0) {
    throw new FlujoMensualInvalido(
      `"${HOJA_FLUJO_MENSUAL}" no trae el encabezado "Partida Presupuestal" en sus primeras ${FILAS_A_BUSCAR_ENCABEZADO} filas.`,
    );
  }

  const encabezado = hoja.filas[filaEncabezado]!;
  const colPartida = encabezado.findIndex((c) => texto(c) === "Partida Presupuestal");
  const colSubpartida = encabezado.findIndex((c) => texto(c) === "Sub Partida");
  const colTotal = encabezado.findIndex((c) => texto(c) === "Total");
  if (colSubpartida < 0 || colTotal < 0) {
    throw new FlujoMensualInvalido(
      `"${HOJA_FLUJO_MENSUAL}" no trae las columnas "Sub Partida" y "Total".`,
    );
  }

  let egresosTotales: string | null = null;
  const porSubpartida = new Map<string, string>();

  for (const fila of hoja.filas.slice(filaEncabezado + 1)) {
    const partida = texto(fila[colPartida]);
    if (partida === "GRAN TOTAL") {
      egresosTotales = decimalDeCelda(fila[colTotal] ?? null);
      continue;
    }
    const subpartida = texto(fila[colSubpartida]);
    const total = decimalDeCelda(fila[colTotal] ?? null);
    if (!partida || !subpartida || total === null) continue;
    if (subpartida.startsWith("Total ")) continue; // subtotal de la partida
    porSubpartida.set(llaveSubpartida(partida, subpartida), total);
  }

  if (egresosTotales === null) {
    throw new FlujoMensualInvalido(
      `"${HOJA_FLUJO_MENSUAL}" no trae la fila "GRAN TOTAL" con un número en "Total".`,
    );
  }

  return { egresosTotales, porSubpartida };
}
