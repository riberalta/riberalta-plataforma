import {
  CuerpoTabla,
  EncabezadoTabla,
  PieTabla,
  Tabla,
  Td,
  TdTotal,
  Th,
} from "@/components/ui/tabla";
import { formatoMes, formatoSaldo } from "@/lib/formato";
import { colorDeSerie } from "@/lib/graficas/series";
import type { MovimientoDeFlujo } from "@/lib/queries/lectura";
import { seriesPresentes } from "./conceptos";

/**
 * Flujo mensual (task 013, `lectura.v_flujo_mensual`) — **un renglón por mes y
 * una columna por concepto** (task 044, a pedido de Alex: la versión de un
 * renglón por mes × concepto repetía el mes y se leía dispersa).
 *
 * Pivotar es acomodar, no calcular: cada celda es exactamente el `monto` que
 * Postgres ya agregó para ese (mes, concepto). Por eso tampoco hay columna de
 * "total del mes": sumarla aquí sería agregar dinero en TypeScript (regla 2).
 * Un total por mes es una vista nueva —`sum(monto) group by mes`—.
 *
 * Las columnas son las de la gráfica de arriba (`seriesPresentes`), en el mismo
 * orden y con el mismo punto de color, para que tabla y gráfica se lean juntas.
 *
 * El renglón Total (task 055) es el total de cada concepto en todo el
 * horizonte, y llega ya sumado de Postgres (`totalesDeFlujo`), no se suma aquí.
 */
export function TablaFlujo({
  movimientos,
  totales,
}: {
  movimientos: readonly MovimientoDeFlujo[];
  /** Total por concepto, por clave de concepto. */
  totales: ReadonlyMap<string, number | null>;
}) {
  const series = seriesPresentes(movimientos);

  // Los meses en el orden en que llegan (`flujoMensual()` ya viene del más
  // reciente hacia atrás); cada uno con el monto de cada concepto.
  const porMes = new Map<string, Map<string, number>>();
  for (const m of movimientos) {
    const conceptos = porMes.get(m.mes) ?? new Map<string, number>();
    conceptos.set(m.concepto, m.monto);
    porMes.set(m.mes, conceptos);
  }

  // Ancho a la medida de las columnas: estirada a todo lo ancho, dos o tres
  // conceptos quedaban lejos del mes y la tabla se leía dispersa (task 044).
  const ancho =
    series.length <= 2
      ? "max-w-3xl"
      : series.length <= 4
        ? "max-w-4xl"
        : "max-w-6xl";

  return (
    <div className={ancho}>
      <Tabla>
        <EncabezadoTabla>
          <tr className="whitespace-nowrap border-b">
            <Th className="w-28">Mes</Th>
            {series.map((s) => (
              <Th key={s.clave} className="text-right">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="size-2 rounded-full"
                    style={{ backgroundColor: colorDeSerie(s.serie) }}
                  />
                  {s.etiqueta}
                </span>
              </Th>
            ))}
          </tr>
        </EncabezadoTabla>

        <CuerpoTabla>
          {[...porMes.entries()].map(([mes, conceptos]) => (
            <tr key={mes} className="whitespace-nowrap">
              <Td className="h-8 py-1.5 font-medium">{formatoMes(mes)}</Td>
              {series.map((s) => {
                const monto = conceptos.get(s.clave);
                if (monto === undefined) {
                  return (
                    <Td
                      key={s.clave}
                      className="h-8 py-1.5 text-right text-muted-foreground"
                    >
                      —
                    </Td>
                  );
                }
                const saldo = formatoSaldo(monto);
                return (
                  <Td
                    key={s.clave}
                    className={`num h-8 py-1.5 text-right ${saldo.clase}`}
                  >
                    {saldo.texto}
                  </Td>
                );
              })}
            </tr>
          ))}
        </CuerpoTabla>

        <PieTabla>
          <tr className="whitespace-nowrap">
            <TdTotal className="h-8 py-1.5">Total</TdTotal>
            {series.map((s) => {
              const total = totales.get(s.clave) ?? null;
              if (total === null) {
                return (
                  <Td key={s.clave} className="h-8 py-1.5 text-right text-muted-foreground">
                    —
                  </Td>
                );
              }
              const saldo = formatoSaldo(total);
              return (
                <Td key={s.clave} className={`num h-8 py-1.5 text-right ${saldo.clase}`}>
                  {saldo.texto}
                </Td>
              );
            })}
          </tr>
        </PieTabla>
      </Tabla>
    </div>
  );
}
