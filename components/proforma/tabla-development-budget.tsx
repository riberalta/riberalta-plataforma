import { CuerpoTabla, EncabezadoTabla, PieTabla, Tabla, Td, TdTotal, Th } from "@/components/ui/tabla";
import { formatoMoneda } from "@/lib/formato";

/** La llave que A.2 escribe con la suma de los demás conceptos — va al pie, no al cuerpo. */
const CLAVE_TOTAL = "Total Development Budget";

/**
 * El desglose por concepto del Development Budget — informativo, sin
 * "equivalente vivo" al lado. Task 023 §1.1/§2: los nombres de estos once
 * conceptos ("Costo Terreno Real", "Total Costo Directo Construcción"…) no
 * tienen mapeo a `canonico.partidas`, así que esta tabla no compara, solo
 * muestra lo que trae la foto. La comparación contra lo real vive en la
 * tabla de rubros, por `naturaleza`.
 */
export function TablaDevelopmentBudget({
  developmentBudget,
}: {
  developmentBudget: Record<string, number>;
}) {
  const conceptos = Object.entries(developmentBudget).filter(
    ([clave]) => clave !== CLAVE_TOTAL,
  );
  const total = developmentBudget[CLAVE_TOTAL] ?? null;

  return (
    <Tabla className="min-w-[420px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Concepto</Th>
          <Th className="text-right">Importe</Th>
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {conceptos.map(([concepto, importe]) => (
          <tr key={concepto} className="whitespace-nowrap">
            <Td>{concepto}</Td>
            <Td className="num text-right">{formatoMoneda(importe)}</Td>
          </tr>
        ))}
      </CuerpoTabla>

      <PieTabla>
        <tr className="whitespace-nowrap">
          <TdTotal>Total</TdTotal>
          <Td className="num text-right">{formatoMoneda(total)}</Td>
        </tr>
      </PieTabla>
    </Tabla>
  );
}
