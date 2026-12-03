import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { formatoFecha, formatoPorcentaje } from "@/lib/formato";
import type { CorteDeAvance } from "@/lib/queries/obra";

/**
 * Avance físico por concepto — el corte más reciente de cada fase (la
 * curva-S resumida a "dónde va cada una hoy"). No es la serie completa: para
 * eso está `canonico.avance_obra`, consultable por fecha; esta tabla es el
 * estado actual, mismo nivel de detalle que el resto de "Obra".
 */
export function TablaAvance({
  avancePorConcepto,
}: {
  avancePorConcepto: ReadonlyMap<string, CorteDeAvance>;
}) {
  const filas = [...avancePorConcepto.values()].sort(
    (a, b) => b.porcentaje - a.porcentaje,
  );

  return (
    <Tabla className="min-w-[560px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Concepto</Th>
          <Th className="text-right">Avance</Th>
          <Th>Corte</Th>
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {filas.map((fila) => (
          <tr key={fila.concepto} className="whitespace-nowrap">
            <Td className="font-medium">{fila.concepto}</Td>
            <Td className="num text-right">{formatoPorcentaje(fila.porcentaje)}</Td>
            <Td className="text-muted-foreground">{formatoFecha(fila.fecha_corte)}</Td>
          </tr>
        ))}
      </CuerpoTabla>
    </Tabla>
  );
}
