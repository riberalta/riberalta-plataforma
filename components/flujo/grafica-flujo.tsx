import { BarrasMensuales, type ColumnaMensual } from "@/components/graficas/barras-mensuales";
import { formatoMes, formatoMoneda, formatoMonedaKpi } from "@/lib/formato";
import type { MovimientoDeFlujo } from "@/lib/queries/lectura";
import { seriesPresentes, type SerieDeFlujo } from "./conceptos";

/**
 * Una columna por mes, ascendente. `flujoMensual()` viene descendente porque
 * la tabla lee del más reciente hacia atrás; un eje de tiempo se lee al
 * revés. El mes es `YYYY-MM-DD`, así que ordenar el texto ordena la fecha.
 */
function columnasPorMes(
  movimientos: readonly MovimientoDeFlujo[],
  series: readonly SerieDeFlujo[],
): ColumnaMensual[] {
  // Agrupar renglones en un mapa por (mes, concepto) es leer la vista, no
  // sumarla: cada celda es exactamente el `monto` que Postgres ya agregó.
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
      valores: series.map((s) => conceptos.get(s.clave) ?? null),
    };
  });
}

/**
 * Barras mensuales por concepto sobre `lectura.v_flujo_mensual` — task 027,
 * fase 4. Una barra por concepto por mes, agrupadas y no apiladas: apilar
 * obligaría a sumar el mes, y "el total del mes" es la cifra que la vista
 * no trae y la regla 2 prohíbe fabricar aquí (task 013). Los egresos ya
 * vienen negativos desde la vista y se pintan bajo el eje cero tal cual.
 *
 * Con cero movimientos la página muestra `SinFlujo` y este componente no se
 * monta; aun así, `BarrasMensuales` resuelve por sí solo un arreglo vacío.
 */
export function GraficaFlujo({
  movimientos,
  className,
}: {
  movimientos: readonly MovimientoDeFlujo[];
  className?: string;
}) {
  const series = seriesPresentes(movimientos);
  const columnas = columnasPorMes(movimientos, series);

  return (
    <BarrasMensuales
      titulo="Flujo mensual por concepto"
      descripcion="Lo que entró y salió de caja cada mes, según la vista v_flujo_mensual. Sin total del mes, a propósito."
      columnas={columnas}
      series={series}
      formatoEje={formatoMonedaKpi}
      formatoValor={formatoMoneda}
      className={className}
    />
  );
}
