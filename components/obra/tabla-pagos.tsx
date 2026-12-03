import {
  CuerpoTabla,
  EncabezadoTabla,
  PieTabla,
  Tabla,
  Td,
  Th,
} from "@/components/ui/tabla";
import { formatoFecha, formatoMoneda, GUION } from "@/lib/formato";
import type { PagoDeContratista } from "@/lib/queries/obra";

/**
 * Los pagos que componen el acumulado de un contratista.
 *
 * ---------------------------------------------------------------------------
 * De dónde salen, y por qué no se filtran por nombre
 * ---------------------------------------------------------------------------
 * De `lectura.v_trazabilidad_gastos` filtrada por `beneficiario_id`, que es la
 * columna que agregó la migración 025. **Filtrar por nombre fusionaría terceros
 * distintos**: `Honorarios CI Banco`, `… 3122` y `… 3123` son tres filas con
 * gastos propios, y un filtro por prefijo sumaría $5,073,925.80 donde el
 * catálogo dice $1,988,325.80.
 *
 * ---------------------------------------------------------------------------
 * La columna «Contrato» es la mitad del propósito de esta tabla
 * ---------------------------------------------------------------------------
 * Un pago sin contrato asignado **no es un error**: es el estado de los 455
 * gastos hasta que alguien los ligue. Lo que la columna permite es ver de un
 * vistazo cuánto falta por asignar, que es el trabajo de la Fase 3 del task 020
 * —75 movimientos entre los tres contratistas grandes—.
 *
 * Cada renglón conserva su procedencia: hoja y fila del archivo de origen. Es la
 * regla 3 del proyecto — *"¿de dónde sacaste ese número?"* tiene que tener
 * respuesta exacta— y aquí importa el doble, porque es la pantalla donde alguien
 * va a discutir un pago con su contratista enfrente.
 */
export function TablaPagos({
  pagos,
  totalPagado,
}: {
  pagos: readonly PagoDeContratista[];
  /**
   * `v_proveedores.pagado` del mismo contratista. Llega como prop y **no se
   * suma aquí**: es la misma cifra que pinta el catálogo, y sumarla otra vez
   * en el componente es cómo empiezan a divergir dos pantallas.
   */
  totalPagado: number;
}) {
  const sinAsignar = pagos.filter((p) => p.contrato_id === null).length;

  return (
    <Tabla className="min-w-[820px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Fecha</Th>
          <Th>Concepto</Th>
          <Th>Partida</Th>
          <Th>Origen</Th>
          <Th>Contrato</Th>
          <Th className="text-right">Monto</Th>
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {pagos.map((p) => (
          <tr key={p.gasto_id} className="whitespace-nowrap">
            <Td className="num">{formatoFecha(p.fecha)}</Td>
            <Td className="max-w-[280px] truncate" title={p.concepto}>
              {p.concepto}
            </Td>
            <Td>{p.partida}</Td>
            <Td className="text-micro text-muted-foreground">
              {/*
                La procedencia exacta: archivo, hoja y fila. Un gasto que diga
                "fila 5" tiene que estar en la fila 5 del Excel — es lo que
                `lib/ingesta/libro.ts` se cuidó de no perder.
              */}
              {p.nombre_archivo ? (
                <>
                  {p.hoja ?? GUION}
                  {p.fila ? `:${p.fila}` : ""}
                </>
              ) : (
                p.origen
              )}
            </Td>
            <Td>
              {p.contrato_id ? (
                <span className="text-nota">Asignado</span>
              ) : (
                <span className="text-nota text-muted-foreground">
                  sin asignar
                </span>
              )}
            </Td>
            <Td className="num text-right font-medium">
              {formatoMoneda(p.monto)}
            </Td>
          </tr>
        ))}
      </CuerpoTabla>

      <PieTabla>
        <tr>
          <Td colSpan={5} className="whitespace-normal font-normal">
            <span className="text-nota">
              {/*
                Se dice cuántos faltan por asignar, con número. Un "algunos" o un
                color no son dato auditable, y esta cifra es literalmente la
                lista de trabajo de quien esté ligando pagos a contratos.
              */}
              {sinAsignar > 0
                ? `${sinAsignar} de ${pagos.length} pagos todavía no están asignados a un contrato.`
                : `Los ${pagos.length} pagos están asignados a un contrato.`}
            </span>
          </Td>
          <Td className="num text-right">{formatoMoneda(totalPagado)}</Td>
        </tr>
      </PieTabla>
    </Tabla>
  );
}
