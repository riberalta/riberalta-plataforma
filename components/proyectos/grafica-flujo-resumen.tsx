import { BarrasMensuales, type ColumnaMensual } from "@/components/graficas/barras-mensuales";
import { CONCEPTOS_DE_FLUJO } from "@/components/flujo/conceptos";
import { formatoMes, formatoMoneda, formatoMonedaKpi } from "@/lib/formato";
import type { Serie } from "@/lib/graficas/series";
import type { MovimientoDeFlujo } from "@/lib/queries/lectura";

type SerieDeGrafica = { clave: string; etiqueta: string; serie: Serie };

/** Las dos claves de esta versión compacta — task 033 §5. */
const CLAVES_COMPACTAS: readonly string[] = ["cobranza", "egreso_operativo"];

/**
 * Las dos series, en el orden fijo de `CONCEPTOS_DE_FLUJO` (cobranza primero,
 * egreso operativo después — el mismo orden del título "cobranza vs.
 * gastos"). No se duplica el mapa de etiquetas/colores: se filtra el que ya
 * existe en `components/flujo/conceptos.ts`.
 */
const SERIES: readonly SerieDeGrafica[] = CONCEPTOS_DE_FLUJO.filter((c) =>
  CLAVES_COMPACTAS.includes(c.clave),
);

/**
 * Una columna por mes, ascendente, solo con las dos series de arriba.
 * `flujoMensual()` viene descendente porque la tabla de `/flujo` lee del más
 * reciente hacia atrás; un eje de tiempo se lee al revés.
 *
 * Agrupar renglones en un `Map` por (mes, concepto) es leer la vista, no
 * sumarla: cada celda es exactamente el `monto` que Postgres ya agregó —
 * mismo patrón que `columnasPorMes` en `components/flujo/grafica-flujo.tsx`.
 */
function columnasPorMes(movimientos: readonly MovimientoDeFlujo[]): ColumnaMensual[] {
  const porMes = new Map<string, Map<string, number>>();
  for (const m of movimientos) {
    const conceptos = porMes.get(m.mes) ?? new Map<string, number>();
    conceptos.set(m.concepto, m.monto);
    porMes.set(m.mes, conceptos);
  }

  return [...porMes.keys()].sort().map((mes) => {
    const conceptos = porMes.get(mes)!;
    return {
      etiqueta: formatoMes(mes),
      valores: SERIES.map((s) => conceptos.get(s.clave) ?? null),
    };
  });
}

/**
 * Versión compacta de `GraficaFlujo` (`/flujo`) para el resumen del proyecto
 * — task 033 §5, panel "Flujo mensual · cobranza vs. gastos". Solo dos de
 * los siete conceptos de `lectura.v_flujo_mensual`: cobranza y egreso
 * operativo. Los demás (capital, préstamos, traspasos) quedan fuera de esta
 * lectura rápida y siguen completos en `/flujo` — filtrar antes de agrupar
 * no es calcular (regla 2): cada barra sigue siendo el `monto` que la vista
 * ya sumó, nunca una suma nueva.
 *
 * Reutiliza `BarrasMensuales` tal cual, sin tocarlo.
 */
export function GraficaFlujoResumen({
  movimientos,
  className,
}: {
  movimientos: readonly MovimientoDeFlujo[];
  className?: string;
}) {
  const filtrados = movimientos.filter((m) => CLAVES_COMPACTAS.includes(m.concepto));
  const columnas = columnasPorMes(filtrados);

  return (
    <BarrasMensuales
      titulo="Flujo mensual · cobranza vs. gastos"
      columnas={columnas}
      series={SERIES}
      formatoEje={formatoMonedaKpi}
      formatoValor={formatoMoneda}
      className={className}
    />
  );
}
