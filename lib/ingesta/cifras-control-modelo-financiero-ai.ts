import "server-only";

import XLSX from "xlsx";
import { sumarDecimales } from "./dinero.ts";

/**
 * T4 (validar) de `modelo_financiero_ai_v1` — puerto de
 * `etl_modelo_financiero_ai.py::extraer_cifras_control()` a TypeScript. Task
 * 022 Fase A.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ ESTE MÓDULO NO USA `lib/ingesta/libro.ts`
 * ---------------------------------------------------------------------------
 * `libro.ts` lee con `cellFormula: false` a propósito — no le hace falta la
 * fórmula para el ledger, y pedirla es más memoria y más superficie sobre un
 * archivo que sube el cliente. Pero `Avance de Egresos` sí la necesita:
 *
 * Las columnas `Partida` y `Concepto del Modelo` de esa hoja son fórmulas que
 * apuntan a `Egresos Por Fecha` (p.ej. `='Egresos Por Fecha'!A22`). En los 30
 * archivos sintéticos de San Jerónimo (generados y re-guardados con openpyxl
 * sin abrir Excel de por medio) esas fórmulas **perdieron su valor cacheado**,
 * así que leerlas como valor da `undefined`. La columna `Ejercido a la Fecha`
 * (numérica, literal, no fórmula) sí se lee bien siempre.
 *
 * Se resuelve igual que en Python: si el valor cacheado falta, se sigue la
 * fórmula hasta `Egresos Por Fecha`, que sí conserva texto literal. Un archivo
 * real del cliente, abierto y guardado por Excel de verdad, no debería tener
 * este problema —tendría el valor cacheado— pero el resolutor funciona en los
 * dos casos.
 *
 * Por eso este módulo hace su propia lectura con `cellFormula: true`, sobre
 * los bytes crudos, en vez de reusar un `Libro` ya parseado.
 */

const HOJA_AVANCE = "Avance de Egresos";
const FILA_INICIO_DATOS = 7; // 1-indexed; la fila 6 es el encabezado
const TOPE_FILAS = 100; // esta hoja no debería tener cientos de renglones

const REF_FORMULA = /^(?:'([^']+)'|([A-Za-z0-9_]+))!([A-Z]+\d+)$/;

export class HojaDeCifrasControlInvalida extends Error {}

export type CifrasControlDeCorrida = {
  readonly egresosTotales: string;
  readonly presupuestoTotal: string;
  readonly egresosPorPartida: Readonly<Record<string, string>>;
};

/** El valor cacheado de una celda, sin seguir fórmulas. */
function valorCrudo(hoja: XLSX.WorkSheet, direccion: string): unknown {
  return hoja[direccion]?.v;
}

/**
 * El valor de una celda de TEXTO, cacheado o, si se perdió, siguiendo su
 * fórmula un nivel hacia la hoja referenciada. No sirve para números —esta
 * hoja nunca pierde el cache de sus columnas numéricas, que son literales.
 *
 * 🚨 **`t === "z"` es la señal de "no hay valor cacheado", no `v` vacío.**
 * Con `sheetStubs: true` (necesario para que SheetJS no descarte la celda
 * entera cuando el XML trae `<f>…</f><v></v>` sin `t`, que es justo el caso de
 * estas fórmulas), una celda-fórmula sin caché llega como
 * `{ t: "z", f: "...", v: 0 }` — el `v: 0` es un relleno de la librería, no un
 * valor real. Comprobar solo `v !== null` habría leído `"0"` como si fuera el
 * nombre de una partida.
 */
function valorDeTextoConFormula(
  libro: XLSX.WorkBook,
  hoja: XLSX.WorkSheet,
  direccion: string,
): string | null {
  const celda = hoja[direccion];
  if (!celda) return null;

  if (celda.t !== "z" && celda.v !== undefined && celda.v !== null && celda.v !== "") {
    return String(celda.v);
  }

  const formula = celda.f;
  if (typeof formula !== "string") return null;

  const coincidencia = REF_FORMULA.exec(formula);
  if (!coincidencia) return null;

  const nombreHojaRef = coincidencia[1] ?? coincidencia[2]!;
  const celdaRef = coincidencia[3]!;
  const hojaRef = libro.Sheets[nombreHojaRef];
  if (!hojaRef) return null;

  const valor = valorCrudo(hojaRef, celdaRef);
  return valor === undefined || valor === null || valor === "" ? null : String(valor);
}

function comoDecimal(valor: unknown): string {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor.toFixed(2);
  return "0.00";
}

/**
 * Lee `Avance de Egresos` del archivo y devuelve las cifras de control de
 * ESTA corrida: total ejercido y el desglose por partida. Reemplaza a la hoja
 * `P&L` que usaba `ahuehuetes_v1`, que este formato no trae (task 021 §7).
 *
 * Recibe los bytes crudos porque necesita `cellFormula: true` — ver la nota
 * de arriba sobre por qué no reusa `leerLibro()`.
 */
export function extraerCifrasControl(bytes: Uint8Array): CifrasControlDeCorrida {
  const libro = XLSX.read(bytes, {
    type: "buffer",
    cellDates: true,
    cellFormula: true,
    cellStyles: false,
    cellHTML: false,
    // Sin esto, SheetJS descarta por completo una celda-fórmula cuyo XML trae
    // `<v></v>` vacío sin `t` — que es exactamente cómo quedan `Partida` y
    // `Concepto del Modelo` en estos archivos (openpyxl no recalcula al
    // guardar). Verificado contra el XML crudo: la celda SÍ trae `<f>`, y sin
    // `sheetStubs` `hoja["B7"]` da `undefined`, no un objeto con `.f`.
    sheetStubs: true,
  });

  const hoja = libro.Sheets[HOJA_AVANCE];
  if (!hoja) {
    throw new HojaDeCifrasControlInvalida(`No se encontró la hoja "${HOJA_AVANCE}".`);
  }

  const ejercidoPorPartida = new Map<string, string[]>();
  let totalPresupuesto: string | null = null;
  let totalEjercido: string | null = null;

  for (let fila = FILA_INICIO_DATOS; fila < FILA_INICIO_DATOS + TOPE_FILAS; fila++) {
    const n = valorCrudo(hoja, `A${fila}`);
    const conceptoModelo = valorCrudo(hoja, `C${fila}`);

    if (conceptoModelo === "TOTAL") {
      totalPresupuesto = comoDecimal(valorCrudo(hoja, `D${fila}`));
      totalEjercido = comoDecimal(valorCrudo(hoja, `E${fila}`));
      break;
    }

    if (n === undefined || n === null) continue;

    const partida = valorDeTextoConFormula(libro, hoja, `B${fila}`);
    const ejercido = comoDecimal(valorCrudo(hoja, `E${fila}`));

    if (partida) {
      ejercidoPorPartida.set(partida, [...(ejercidoPorPartida.get(partida) ?? []), ejercido]);
    }
  }

  if (totalEjercido === null) {
    throw new HojaDeCifrasControlInvalida(
      `"${HOJA_AVANCE}" no trae una fila "TOTAL" en las primeras ${TOPE_FILAS} filas ` +
        "de datos. No hay contra qué validar la corrida.",
    );
  }

  const egresosPorPartida: Record<string, string> = {};
  for (const [partida, montos] of ejercidoPorPartida) {
    const suma = sumarDecimales(montos);
    if (suma !== "0.00") egresosPorPartida[partida] = suma;
  }

  return {
    egresosTotales: totalEjercido,
    presupuestoTotal: totalPresupuesto ?? "0.00",
    egresosPorPartida,
  };
}
