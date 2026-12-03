import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { formatoEntero, formatoMoneda } from "@/lib/formato";
import type { TotalDeCorrida } from "@/lib/queries/ingesta";

/**
 * Total por hoja de una corrida — task 029.
 *
 * Alex, revisando Mes 03: "agrégame un total para confirmar visualmente el
 * monto". Sale de `lectura.v_totales_de_corrida` ya sumado por Postgres
 * (regla 2): aquí no se suma ni se combina nada, se pinta una fila por hoja.
 *
 * Qué cuenta en `renglones`/`monto`: todo lo que no está descartado, con los
 * dudosos sin resolver incluidos — así el total es "lo que trae esta hoja" y
 * no cambia de tamaño a mitad de la revisión. `pendientes` dice cuántos
 * siguen por revisar y `sinMonto` cuántos no traen un monto numérico (una
 * propuesta vacía cuenta, HIGH del code review de la 029). Gastos e ingresos
 * NO se suman entre sí: son hojas distintas y ese cruce no significa nada.
 */
export function TotalesDeCorrida({ totales }: { totales: readonly TotalDeCorrida[] }) {
  if (totales.length === 0) return null;

  return (
    <section className="rounded-card border bg-card shadow-[var(--shadow)]">
      <h2 className="border-b p-4 text-dato font-medium">Total por hoja</h2>
      <div className="p-2">
        <Tabla>
          <EncabezadoTabla>
            <tr>
              <Th>Hoja</Th>
              <Th className="text-right">Renglones</Th>
              <Th className="text-right">Monto</Th>
              <Th className="text-right">Por revisar</Th>
              <Th className="text-right">Descartados</Th>
            </tr>
          </EncabezadoTabla>
          <CuerpoTabla>
            {totales.map((t) => (
              <tr key={`${t.hoja ?? "—"}-${t.destino}`}>
                <Td>{t.hoja ?? "—"}</Td>
                <Td className="text-right tabular-nums">{formatoEntero(t.renglones)}</Td>
                <Td className="text-right tabular-nums">
                  {formatoMoneda(t.monto)}
                  {t.sinMonto > 0 && (
                    <span
                      className="ml-1 text-micro text-warning"
                      title="Renglones que cuentan pero no traen un monto numérico en la propuesta; no suman"
                    >
                      ({formatoEntero(t.sinMonto)} sin monto)
                    </span>
                  )}
                </Td>
                <Td className="text-right tabular-nums">
                  {t.pendientes > 0 ? formatoEntero(t.pendientes) : "—"}
                </Td>
                <Td className="text-right tabular-nums">
                  {t.descartados > 0 ? formatoEntero(t.descartados) : "—"}
                </Td>
              </tr>
            ))}
          </CuerpoTabla>
        </Tabla>
      </div>
    </section>
  );
}
