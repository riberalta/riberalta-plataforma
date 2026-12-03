import {
  CuerpoTabla,
  EncabezadoTabla,
  PieTabla,
  Tabla,
  Td,
  Th,
} from "@/components/ui/tabla";
import { formatoEntero, formatoMetros } from "@/lib/formato";
import type { ComponenteDeUnidad } from "@/lib/queries/lectura";

/**
 * COMPOSICIÓN: qué unidades físicas cubre el contrato.
 *
 * Existe por las fusionadas —PB-03 y PB-04, PH-03 y PH-04—: dos departamentos
 * bajo un solo contrato. **No se aplanan.** Aplanarlas pierde los m² o duplica
 * el contrato, y es justo el renglón que el cliente conoce de memoria.
 *
 * Los totales del pie **no los suma este componente**: vienen de
 * `v_unidad_composicion` como funciones de ventana, repetidos en cada fila. Es
 * la regla 2 del proyecto, y la razón de que la vista los traiga.
 */
export function BloqueComposicion({
  componentes,
}: {
  componentes: readonly ComponenteDeUnidad[];
}) {
  if (componentes.length === 0) {
    return (
      <p className="text-nota text-muted-foreground">
        Esta unidad de venta no tiene unidades físicas asociadas. Es un contrato
        sin departamento vinculado, y por eso no muestra superficie.
      </p>
    );
  }

  const totales = componentes[0];

  return (
    <div className="space-y-2">
      <Tabla className="min-w-[520px]">
        <EncabezadoTabla>
          <tr className="border-b">
            <Th>Unidad</Th>
            <Th>Tipo</Th>
            <Th>Nivel</Th>
            <Th className="text-right">Interior</Th>
            <Th className="text-right">Exterior</Th>
            <Th className="text-right">Total</Th>
          </tr>
        </EncabezadoTabla>

        <CuerpoTabla>
          {componentes.map((componente) => (
            <tr key={componente.unidad_id}>
              <Td className="font-medium">{componente.etiqueta}</Td>
              <Td>{componente.tipo}</Td>
              <Td className={componente.nivel ? undefined : "text-muted-foreground"}>
                {componente.nivel ?? "—"}
              </Td>
              <Td className="num text-right">
                {formatoMetros(componente.m2_interior)}
              </Td>
              <Td className="num text-right">
                {formatoMetros(componente.m2_exterior)}
              </Td>
              <Td className="num text-right">
                {formatoMetros(componente.m2_unidad)}
              </Td>
            </tr>
          ))}
        </CuerpoTabla>

        {componentes.length > 1 && (
          <PieTabla>
            <tr>
              <Td className="font-medium">Total</Td>
              <Td colSpan={2} className="text-muted-foreground">
                {formatoEntero(totales.unidades_fisicas)} unidades físicas
              </Td>
              <Td className="num text-right">
                {formatoMetros(totales.m2_interior_total)}
              </Td>
              <Td className="num text-right">
                {formatoMetros(totales.m2_exterior_total)}
              </Td>
              <Td className="num text-right">
                {formatoMetros(totales.m2_total)}
              </Td>
            </tr>
          </PieTabla>
        )}
      </Tabla>

      <p className="text-nota text-muted-foreground">
        Sale de <code className="font-mono">canonico.unidad_venta_componente</code>
        . Un contrato puede cubrir varios departamentos y no se aplana.
      </p>
    </div>
  );
}
