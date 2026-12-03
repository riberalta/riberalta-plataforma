import { mesesEntrePagos, type ConceptoPlan, type ReglaDeDia, type TerminosVenta } from "./esquemas.ts";
import { centavosDe } from "./candado-cifras.ts";

/**
 * Términos de un contrato → el calendario de pagos — task 062 §3.2 (3).
 *
 * **Toda la aritmética del plan vive aquí, en código, nunca en el modelo**
 * (regla 1). "24 pagos iguales de $350,625.00 el último día hábil de cada mes
 * a partir de diciembre del 2025" llega como `{numero: 24, montoCada,
 * primerMes: "2025-12", dia: "ultimo_habil"}` y aquí se vuelven 24 filas.
 * Si la serie solo trae el total, se reparte al centavo y **el último pago
 * absorbe el redondeo**.
 *
 * En centavos con `BigInt`, igual que `lib/cargar-pactado-desde-hoja.ts`:
 * nada de `number` para dinero.
 *
 * "Día hábil" = lunes a viernes. No conoce feriados: si el contrato cae en un
 * feriado, la fecha sale un día hábil después del real y el usuario lo ve y lo
 * corrige en la pantalla de confirmación. Documentado, no escondido.
 */

export type PagoExpandido = {
  readonly numero: number;
  readonly concepto: ConceptoPlan;
  /** Decimal exacto, `"350625.00"`. */
  readonly monto: string;
  /** `AAAA-MM-DD`, o `null` si el documento no la da y nadie la ha puesto. */
  readonly fecha: string | null;
  /** De qué término salió: `pago:0`, `serie:1:12`. */
  readonly origen: string;
  readonly pagina: number | null;
};

export type ProblemaDePlan =
  | { tipo: "serie_no_cuadra"; serie: number; numero: number; montoCada: string; montoTotal: string; producto: string }
  | { tipo: "monto_ilegible"; origen: string; valor: string }
  | { tipo: "serie_sin_monto"; serie: number }
  | { tipo: "mes_ilegible"; serie: number; valor: string }
  | { tipo: "numero_ilegible"; serie: number; valor: string }
  | { tipo: "fecha_por_definir"; origen: string; evento: string | null }
  | { tipo: "plan_no_cuadra"; total: string; precio: string; diferencia: string }
  | { tipo: "sin_pagos" };

export type PlanExpandido = {
  readonly pagos: readonly PagoExpandido[];
  /** Suma exacta de los pagos, `"12175000.00"`. */
  readonly total: string;
  readonly problemas: readonly ProblemaDePlan[];
};

const MAX_PAGOS_POR_SERIE = 600;

export function pesos(centavos: bigint): string {
  const negativo = centavos < BigInt(0);
  const abs = negativo ? -centavos : centavos;
  const entero = abs / BigInt(100);
  const resto = abs % BigInt(100);
  return `${negativo ? "-" : ""}${entero}.${resto.toString().padStart(2, "0")}`;
}

function ultimoDiaDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/**
 * Fecha del pago `i` (0-based) de una serie. `cadaMeses`: 1 mensual, 3
 * trimestral… (task 064); el pago `i` cae en `primerMes + i × cadaMeses`.
 */
export function fechaDeSerie(
  primerMes: string,
  i: number,
  regla: ReglaDeDia,
  diaFijo: number | null,
  cadaMeses = 1,
): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(primerMes.trim());
  if (!m) return null;
  const base = Number(m[1]) * 12 + (Number(m[2]) - 1) + i * cadaMeses;
  const anio = Math.floor(base / 12);
  const mes = (base % 12) + 1;
  const ultimo = ultimoDiaDelMes(anio, mes);
  let dia: number;
  if (regla === "fijo" && diaFijo !== null) {
    dia = Math.min(diaFijo, ultimo);
  } else {
    dia = ultimo;
    if (regla === "ultimo_habil") {
      // 0 = domingo, 6 = sábado
      while ([0, 6].includes(new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay())) dia -= 1;
    }
  }
  return `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** `AAAA-MM-DD` que existe en el calendario (2026-02-30 no): si no, revienta el `::date` al aplicar. */
export function esFechaReal(valor: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!m) return false;
  const f = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return f.getUTCFullYear() === Number(m[1]) && f.getUTCMonth() === Number(m[2]) - 1 && f.getUTCDate() === Number(m[3]);
}

export type FechasAsignadas = Readonly<Record<string, string>>;

/**
 * @param fechasAsignadas fechas que el usuario puso a pagos sin fecha en el
 *   documento, por `origen` (`pago:2`). El evento "firma" se resuelve solo
 *   con `fechaFirma`.
 */
export function expandirPlan(terminos: TerminosVenta, fechasAsignadas: FechasAsignadas = {}): PlanExpandido {
  const problemas: ProblemaDePlan[] = [];
  const crudos: Omit<PagoExpandido, "numero">[] = [];

  terminos.pagos.forEach((p, indice) => {
    const origen = `pago:${indice}`;
    const c = centavosDe(p.monto.valor);
    if (c === null) {
      problemas.push({ tipo: "monto_ilegible", origen, valor: p.monto.valor });
      return;
    }
    const candidata =
      fechasAsignadas[origen] ??
      p.fecha?.valor ??
      (p.evento === "firma" ? terminos.fechaFirma?.valor : undefined) ??
      null;
    const fecha = candidata && esFechaReal(candidata) ? candidata : null;
    if (!fecha) problemas.push({ tipo: "fecha_por_definir", origen, evento: p.evento });
    crudos.push({ concepto: p.concepto, monto: pesos(BigInt(c)), fecha, origen, pagina: p.monto.pagina });
  });

  terminos.series.forEach((s, indiceSerie) => {
    const n = /^\d+$/.test(s.numero.valor.trim()) ? Number(s.numero.valor) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > MAX_PAGOS_POR_SERIE) {
      problemas.push({ tipo: "numero_ilegible", serie: indiceSerie, valor: s.numero.valor });
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(s.primerMes.valor.trim())) {
      problemas.push({ tipo: "mes_ilegible", serie: indiceSerie, valor: s.primerMes.valor });
      return;
    }
    const cada = s.montoCada ? centavosDe(s.montoCada.valor) : null;
    const total = s.montoTotal ? centavosDe(s.montoTotal.valor) : null;
    if (cada === null && total === null) {
      problemas.push({ tipo: "serie_sin_monto", serie: indiceSerie });
      return;
    }

    let montos: bigint[];
    if (cada !== null) {
      montos = Array.from({ length: n }, () => BigInt(cada));
      const producto = BigInt(cada) * BigInt(n);
      if (total !== null && producto !== BigInt(total)) {
        problemas.push({
          tipo: "serie_no_cuadra",
          serie: indiceSerie,
          numero: n,
          montoCada: pesos(BigInt(cada)),
          montoTotal: pesos(BigInt(total)),
          producto: pesos(producto),
        });
      }
    } else {
      const t = BigInt(total!);
      const parte = t / BigInt(n);
      montos = Array.from({ length: n }, (_, i) => (i === n - 1 ? t - parte * BigInt(n - 1) : parte));
    }

    montos.forEach((monto, i) => {
      crudos.push({
        concepto: s.concepto,
        monto: pesos(monto),
        fecha: fechaDeSerie(s.primerMes.valor, i, s.dia, s.diaFijo, mesesEntrePagos(s)),
        origen: `serie:${indiceSerie}:${i}`,
        pagina: (s.montoCada ?? s.montoTotal)?.pagina ?? null,
      });
    });
  });

  if (crudos.length === 0) problemas.push({ tipo: "sin_pagos" });

  // Numeración por fecha (sin fecha al final, en su orden), como
  // `cobranza:pactado`: el business_key `plan:<unidad>:<n>` sigue esa numeración.
  const ordenados = crudos
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      if (a.p.fecha && b.p.fecha && a.p.fecha !== b.p.fecha) return a.p.fecha < b.p.fecha ? -1 : 1;
      if (a.p.fecha && !b.p.fecha) return -1;
      if (!a.p.fecha && b.p.fecha) return 1;
      return a.i - b.i;
    })
    .map(({ p }, i) => ({ ...p, numero: i + 1 }));

  const suma = ordenados.reduce((s, p) => s + BigInt(centavosDe(p.monto)!), BigInt(0));
  const precio = terminos.precio ? centavosDe(terminos.precio.valor) : null;
  if (precio !== null && crudos.length > 0 && suma !== BigInt(precio)) {
    problemas.push({
      tipo: "plan_no_cuadra",
      total: pesos(suma),
      precio: pesos(BigInt(precio)),
      diferencia: pesos(suma - BigInt(precio)),
    });
  }

  return { pagos: ordenados, total: pesos(suma), problemas };
}
