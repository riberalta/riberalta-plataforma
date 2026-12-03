import { CuerpoTabla, EncabezadoTabla, PieTabla, Tabla, Td, TdTotal, Th } from "@/components/ui/tabla";
import { GUION, formatoMoneda, formatoSaldo, montoOGuion } from "@/lib/formato";
import type { CajaDeCuenta, TotalesDeCaja } from "@/lib/queries/lectura";

const ETIQUETA_TIPO: Record<string, string> = {
  bancaria: "Bancaria",
  efectivo: "Efectivo",
  fideicomiso: "Fideicomiso",
  terceros: "Terceros",
};

/**
 * Tesorería básica (task 025) — solo lectura, sin filtros ni exportar
 * todavía: es el MVP que cierra la carta §03.5, no el módulo completo.
 *
 * Desde la migración 044 (task 054) el saldo incluye el capital que entró o
 * salió por la cuenta, para que cuadre con el banco. La columna Capital dice
 * de dónde sale la diferencia; la suma la hace la vista, no esta tabla.
 *
 * El renglón Total (task 055) llega ya sumado de Postgres (`totalesDeCaja`).
 */
export function TablaCaja({
  cuentas,
  totales,
}: {
  cuentas: readonly CajaDeCuenta[];
  totales: TotalesDeCaja;
}) {
  const saldoTotal = totales.saldo === null ? null : formatoSaldo(totales.saldo);
  return (
    <Tabla className="min-w-[760px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Cuenta</Th>
          <Th>Tipo</Th>
          <Th>Banco</Th>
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
              <Td className="text-muted-foreground">
                {ETIQUETA_TIPO[c.tipo] ?? c.tipo}
              </Td>
              <Td className="text-muted-foreground">{c.banco ?? GUION}</Td>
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
          <Td />
          <Td />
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
  );
}
