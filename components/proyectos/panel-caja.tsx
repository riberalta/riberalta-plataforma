import { CuerpoTabla, EncabezadoTabla, PieTabla, Tabla, Td, TdTotal, Th } from "@/components/ui/tabla";
import { GUION, formatoMoneda, formatoSaldo, montoOGuion } from "@/lib/formato";
import type { CajaDeCuenta, TotalesDeCaja } from "@/lib/queries/lectura";

/**
 * Versión compacta de `TablaCaja` (`/tesoreria`) para el panel "Caja del
 * proyecto · por cuenta" del resumen — task 033 §5. Reutiliza el mismo
 * componente de tabla (`Tabla`/`EncabezadoTabla`/`CuerpoTabla`/`Th`/`Td`) y
 * las mismas columnas de dinero, incluida Capital (migración 044, task 054):
 * sin ella, el saldo no se explica con lo que se ve.
 *
 * Decisión de compactación: se omiten "Tipo" y "Banco" a propósito — en el
 * resumen el panel comparte fila de grid con "Próximos cobros pactados"
 * (task 033 §5), y esas dos columnas no cambian una decisión que se tome
 * desde el resumen; el detalle completo por cuenta, con tipo y banco, sigue
 * intacto en `/tesoreria`.
 *
 * Sin `cuentas`, un estado de texto — no una tabla vacía ni un `$0`
 * fabricado (regla del task: nunca inventar ceros).
 */
export function PanelCaja({
  cuentas,
  totales,
}: {
  cuentas: readonly CajaDeCuenta[];
  /** Renglón Total (task 055), sumado en Postgres por `totalesDeCaja`. */
  totales: TotalesDeCaja;
}) {
  const saldoTotal = totales.saldo === null ? null : formatoSaldo(totales.saldo);
  return (
    <section>
      <h2 className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
        Caja del proyecto · por cuenta
      </h2>

      <div className="mt-3">
        {cuentas.length === 0 ? (
          <p className="text-nota text-muted-foreground">
            Sin cuentas con movimientos todavía.
          </p>
        ) : (
          <Tabla>
            <EncabezadoTabla>
              <tr className="whitespace-nowrap border-b">
                <Th>Cuenta</Th>
                <Th className="text-right">Ingresos</Th>
                <Th className="text-right">Egresos</Th>
                <Th className="text-right">Capital</Th>
                <Th className="text-right">Saldo</Th>
              </tr>
            </EncabezadoTabla>

            <CuerpoTabla>
              {cuentas.map((c) => {
                const saldo = formatoSaldo(c.saldo);
                return (
                  <tr key={c.cuenta_id} className="whitespace-nowrap">
                    <Td className="font-medium">{c.cuenta}</Td>
                    <Td className="num text-right">{formatoMoneda(c.ingresos)}</Td>
                    <Td className="num text-right">{formatoMoneda(c.egresos)}</Td>
                    <Td className="num text-right">
                      {c.capital === 0 ? GUION : formatoMoneda(c.capital)}
                    </Td>
                    <Td className={`num text-right font-medium ${saldo.clase}`}>
                      {saldo.texto}
                    </Td>
                  </tr>
                );
              })}
            </CuerpoTabla>

            <PieTabla>
              <tr className="whitespace-nowrap">
                <TdTotal>Total</TdTotal>
                <Td className="num text-right">{montoOGuion(totales.ingresos)}</Td>
                <Td className="num text-right">{montoOGuion(totales.egresos)}</Td>
                <Td className="num text-right">
                  {totales.capital === 0 ? GUION : montoOGuion(totales.capital)}
                </Td>
                <Td className={`num text-right ${saldoTotal?.clase ?? ""}`}>
                  {saldoTotal?.texto ?? GUION}
                </Td>
              </tr>
            </PieTabla>
          </Tabla>
        )}
      </div>
    </section>
  );
}
