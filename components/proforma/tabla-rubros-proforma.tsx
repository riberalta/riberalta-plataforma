import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { formatoMoneda, formatoPorcentaje } from "@/lib/formato";
import type { RubroComparado } from "@/lib/queries/proforma";

/**
 * Los cinco rubros de `Summary` contra lo erogado por `naturaleza` —
 * `lib/queries/proforma.ts` explica por qué es por `naturaleza` y no por los
 * once conceptos del Development Budget (task 023 §1.1: sin equivalencia de
 * nombres). `real` en `—` no significa cero: significa que ningún gasto del
 * proyecto cae hoy en esa `naturaleza` — el caso esperado de `financiamiento`,
 * que ningún renglón de `canonico.partidas` usa todavía.
 */
export function TablaRubrosProforma({
  rubros,
}: {
  rubros: readonly RubroComparado[];
}) {
  return (
    <Tabla className="min-w-[520px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Rubro</Th>
          <Th className="text-right">Proforma</Th>
          <Th className="text-right">Real a la fecha</Th>
          <Th className="text-right">% ejercido</Th>
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {rubros.map((rubro) => (
          <tr key={rubro.naturaleza} className="whitespace-nowrap">
            <Td className="font-medium">{rubro.concepto}</Td>
            <Td className="num text-right">{formatoMoneda(rubro.proforma)}</Td>
            <Td className="num text-right">{formatoMoneda(rubro.real)}</Td>
            <Td className="num text-right">{formatoPorcentaje(rubro.avance_pct)}</Td>
          </tr>
        ))}
      </CuerpoTabla>
    </Tabla>
  );
}
