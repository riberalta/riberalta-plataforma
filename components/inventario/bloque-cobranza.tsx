import { SinCobranza } from "@/components/inventario/estados-vacios";
import {
  CuerpoTabla,
  EncabezadoTabla,
  PieTabla,
  Tabla,
  Td,
  Th,
} from "@/components/ui/tabla";
import { formatoMes, formatoMoneda, formatoPorCobrar } from "@/lib/formato";
import type { MesDeCobranza, UnidadDeVenta } from "@/lib/queries/lectura";

/**
 * COBRANZA: lo cobrado, mes a mes.
 *
 * **La tabla se colapsa a dos columnas, Mes y Recibido**, y lo dice. La razón
 * es de fondo: `canonico.plan_pagos` está vacío, así que `programado` sale 0 en
 * cada renglón y la diferencia saldría negativa por el total cobrado —una
 * cartera entera en rojo por un dato que nadie ha entregado—. Renderizar ese
 * cero sería fabricar una deuda que no existe.
 *
 * Que se vea así en las treinta unidades es, además, el mejor argumento que va
 * a existir para que el cliente entregue el plan de pagos. Conviene que se vea.
 */
export function BloqueCobranza({
  unidad,
  meses,
}: {
  unidad: UnidadDeVenta;
  meses: readonly MesDeCobranza[];
}) {
  const porCobrar = formatoPorCobrar(unidad.por_cobrar);
  const hayPlan = meses.some((mes) => mes.programado !== 0);

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-card border bg-elevated p-3">
          <dt className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Cobrado
          </dt>
          <dd className="num text-cuerpo font-semibold">
            {formatoMoneda(unidad.cobrado)}
          </dd>
        </div>

        <div className="rounded-card border bg-elevated p-3">
          <dt className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Por cobrar
          </dt>
          <dd className={`num text-cuerpo font-semibold ${porCobrar.clase}`}>
            {porCobrar.texto}
            {porCobrar.nota && (
              <span className="ml-2 font-sans text-nota">{porCobrar.nota}</span>
            )}
          </dd>
        </div>
      </dl>

      {porCobrar.nota && (
        <p className="text-nota text-muted-foreground">
          Se recibió más que el precio de lista. No es deuda ni error de
          migración: es un sobrepago, y está pendiente de aclarar con el cliente.
        </p>
      )}

      {meses.length === 0 ? (
        <SinCobranza />
      ) : (
        <>
          {!hayPlan && (
            <p className="rounded-card border border-dashed p-3 text-nota text-muted-foreground">
              Solo se muestra lo recibido. El plan de pagos pactado por contrato
              todavía no está cargado, así que no se puede calcular una
              diferencia contra lo programado.
            </p>
          )}

          <Tabla className="min-w-[360px]">
            <EncabezadoTabla>
              <tr className="border-b">
                <Th>Mes</Th>
                {hayPlan && <Th className="text-right">Programado</Th>}
                <Th className="text-right">Recibido</Th>
                {hayPlan && <Th className="text-right">Diferencia</Th>}
              </tr>
            </EncabezadoTabla>

            <CuerpoTabla>
              {meses.map((mes) => (
                <tr key={mes.mes}>
                  <Td className="num">{formatoMes(mes.mes)}</Td>
                  {hayPlan && (
                    <Td className="num text-right">
                      {formatoMoneda(mes.programado)}
                    </Td>
                  )}
                  <Td className="num text-right">{formatoMoneda(mes.recibido)}</Td>
                  {hayPlan && (
                    <Td className="num text-right">
                      {formatoMoneda(mes.diferencia)}
                    </Td>
                  )}
                </tr>
              ))}
            </CuerpoTabla>

            <PieTabla>
              <tr>
                {/*
                  El total del pie es `unidad.cobrado`, que viene de
                  `v_unidades`. No se suma la columna de arriba: sumarla daría
                  el mismo número por otro camino, y el día que difirieran nadie
                  sabría cuál creer.
                */}
                <Td className="font-medium">Total</Td>
                {hayPlan && <Td />}
                <Td className="num text-right">{formatoMoneda(unidad.cobrado)}</Td>
                {hayPlan && <Td />}
              </tr>
            </PieTabla>
          </Tabla>
        </>
      )}
    </div>
  );
}
