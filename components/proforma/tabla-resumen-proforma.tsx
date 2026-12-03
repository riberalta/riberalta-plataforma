import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { formatoMoneda, formatoPorcentaje } from "@/lib/formato";
import type { CifraComparada, ComparacionResumen } from "@/lib/queries/proforma";

/**
 * El resumen ejecutivo del proforma, al lado de `v_pyl` — el nivel de
 * `Summary` del archivo original (task 023 §1.1).
 */
const FILAS: ReadonlyArray<{
  etiqueta: string;
  clave: keyof ComparacionResumen;
  formato: (valor: number | null) => string;
}> = [
  { etiqueta: "Ingresos (real: cobrado)", clave: "ingresos_totales", formato: formatoMoneda },
  { etiqueta: "Egresos (real: erogado)", clave: "egresos_totales", formato: formatoMoneda },
  { etiqueta: "Utilidad Neta", clave: "utilidad_neta", formato: formatoMoneda },
  {
    etiqueta: "Margen sobre Ingresos",
    clave: "margen_pct",
    formato: formatoPorcentaje,
  },
];

export function TablaResumenProforma({ resumen }: { resumen: ComparacionResumen }) {
  return (
    <Tabla className="min-w-[520px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Concepto</Th>
          <Th className="text-right">Proforma</Th>
          <Th className="text-right">Real a la fecha</Th>
          <Th className="text-right">% del proforma</Th>
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {FILAS.map((fila) => {
          const cifra: CifraComparada = resumen[fila.clave];
          return (
            <tr key={fila.clave} className="whitespace-nowrap">
              <Td className="font-medium">{fila.etiqueta}</Td>
              <Td className="num text-right">{fila.formato(cifra.proforma)}</Td>
              <Td className="num text-right">{fila.formato(cifra.real)}</Td>
              <Td className="num text-right">{formatoPorcentaje(cifra.avance_pct)}</Td>
            </tr>
          );
        })}
      </CuerpoTabla>
    </Tabla>
  );
}
