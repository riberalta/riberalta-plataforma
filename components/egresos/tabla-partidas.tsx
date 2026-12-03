import { Fragment } from "react";
import Link from "next/link";
import { BarraPorcentaje } from "@/components/egresos/barra-porcentaje";
import { MovimientosDePartida } from "@/components/egresos/movimientos-de-partida";
import {
  CuerpoTabla,
  EncabezadoTabla,
  PieTabla,
  Tabla,
  Td,
  TdTotal,
  Th,
} from "@/components/ui/tabla";
import { etiquetaNaturaleza } from "@/lib/etiquetas";
import {
  formatoEntero,
  formatoMoneda,
  formatoPorcentaje,
  formatoVariacion,
  GUION,
} from "@/lib/formato";
import { hayBaseline, type FilaDePartida } from "@/lib/egresos";
import type {
  MovimientoDeGasto,
  PartidaContraPresupuesto,
} from "@/lib/queries/lectura";

/** Dentro de este margen, la variación se lee en neutro y no en color. */
const TOLERANCIA_PCT = 2;

/**
 * Las once partidas, de mayor a menor erogado.
 *
 * **Server component, y la partida abierta vive en la URL** (`?partida=<id>`).
 * El task proponía un componente cliente que trajera los movimientos al
 * expandir; se resolvió como el inventario, porque sale más barato y más
 * auditable: el enlace de una partida abierta se comparte, el botón atrás
 * funciona, y no hay una segunda ruta de datos hacia el navegador que revisar.
 *
 * **Ninguna cifra se suma aquí.** El total del pie es `v_pyl.egresos_totales`,
 * la misma cifra que el dashboard, y el conteo de movimientos lo cuenta
 * Postgres. Sumar los once renglones se vería idéntico hoy y divergiría el día
 * que una partida quedara fuera de la vista.
 */
export function TablaPartidas({
  filas,
  presupuesto,
  movimientos,
  partidaAbierta,
  totalErogado,
  totalMovimientos,
  ruta,
  hrefTrazabilidad,
}: {
  /** Ya compuestas por `filasDeEgresos`: las con gastos y las solo presupuestadas. */
  filas: readonly FilaDePartida[];
  /** Vacío cuando no hay baseline: entonces no se pintan las tres columnas. */
  presupuesto: readonly PartidaContraPresupuesto[];
  /** Los de la partida abierta, o vacío si no hay ninguna. */
  movimientos: readonly MovimientoDeGasto[];
  partidaAbierta: string | null;
  totalErogado: number | null;
  totalMovimientos: number;
  ruta: string;
  hrefTrazabilidad: string;
}) {
  const conBaseline = hayBaseline(presupuesto);
  const porPartida = new Map(presupuesto.map((p) => [p.partida_id, p]));

  return (
    <Tabla className={conBaseline ? "min-w-[980px]" : "min-w-[720px]"}>
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Partida</Th>
          <Th>Naturaleza</Th>
          <Th className="text-right">Movs</Th>
          <Th className="text-right">Erogado</Th>
          <Th className="text-right">% del total</Th>
          {conBaseline && <Th className="text-right">Presupuestado</Th>}
          {conBaseline && <Th className="text-right">Variación</Th>}
          {conBaseline && <Th className="text-right">% ejercido</Th>}
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {filas.map((partida) => {
          const abierta = partida.partida_id === partidaAbierta;
          const comparacion = porPartida.get(partida.partida_id);
          const variacion = formatoVariacion(comparacion?.pct_ejercido ?? null);

          // `otro` es la naturaleza en la que cae todo gasto que llegó sin
          // partida. Se detecta por el enum y **nunca por el nombre**: el
          // catálogo lo construye el ETL desde el Excel de cada cliente.
          const sinClasificar = partida.naturaleza === "otro";

          // Una partida que solo tiene presupuesto: sin gastos, sin naturaleza,
          // sin nada que expandir.
          const soloPresupuesto = partida.naturaleza === null;

          // Dentro de tolerancia, la variación se lee en neutro: ejercer el
          // 101 % de una partida no es una alarma.
          const dentroDeTolerancia =
            comparacion?.pct_ejercido != null &&
            Math.abs(comparacion.pct_ejercido - 100) <= TOLERANCIA_PCT;

          return (
            <Fragment key={partida.partida_id}>
              <tr
                className={
                  abierta
                    ? "whitespace-nowrap bg-elevated"
                    : "whitespace-nowrap transition-colors hover:bg-elevated"
                }
              >
                <Td className="font-medium">
                  {soloPresupuesto ? (
                    <span className="text-muted-foreground">{partida.partida}</span>
                  ) : (
                    <Link
                      href={abierta ? ruta : `${ruta}?partida=${partida.partida_id}`}
                      scroll={false}
                      className="hover:text-primary"
                    >
                      <span aria-hidden>{abierta ? "▾" : "▸"}</span>{" "}
                      {partida.partida}
                    </Link>
                  )}
                  {soloPresupuesto && (
                    <span className="ml-2 text-micro text-muted-foreground">
                      presupuestada, sin movimientos
                    </span>
                  )}
                  {sinClasificar && (
                    <span className="ml-2 rounded-[6px] border border-warning/30 bg-warning/12 px-1.5 py-0.5 text-micro font-medium text-warning">
                      sin partida asignada en el origen
                    </span>
                  )}
                </Td>

                <Td className="text-muted-foreground">
                  {partida.naturaleza ? etiquetaNaturaleza(partida.naturaleza) : GUION}
                </Td>

                <Td className="num text-right">
                  {formatoEntero(partida.movimientos)}
                </Td>

                <Td className="num text-right">
                  {formatoMoneda(partida.erogado)}
                </Td>

                <Td className="text-right">
                  <BarraPorcentaje
                    pct={partida.pct_del_total}
                    naturaleza={partida.naturaleza}
                  />
                </Td>

                {conBaseline && (
                  <Td className="num text-right">
                    {formatoMoneda(comparacion?.presupuestado ?? null)}
                  </Td>
                )}
                {conBaseline && (
                  <Td
                    className={`num text-right ${
                      dentroDeTolerancia ? "text-muted-foreground" : variacion.clase
                    }`}
                  >
                    {/*
                      El signo va siempre, además del color: el color solo no es
                      dato auditable, y quien no distingue rojo de verde se
                      quedaría sin la información.
                    */}
                    {variacion.texto}
                  </Td>
                )}
                {conBaseline && (
                  <Td className="num text-right">
                    {formatoPorcentaje(comparacion?.pct_ejercido ?? null)}
                  </Td>
                )}
              </tr>

              {abierta && (
                <tr>
                  <Td colSpan={conBaseline ? 8 : 5} className="bg-elevated p-0">
                    <MovimientosDePartida
                      movimientos={movimientos}
                      hrefTrazabilidad={hrefTrazabilidad}
                      esSinClasificar={sinClasificar}
                    />
                  </Td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </CuerpoTabla>

      <PieTabla>
        <tr className="whitespace-nowrap">
          <TdTotal>Total</TdTotal>
          <Td />
          <Td className="num text-right">{formatoEntero(totalMovimientos)}</Td>
          <Td className="num text-right">{formatoMoneda(totalErogado)}</Td>
          <Td />
          {conBaseline && <Td />}
          {conBaseline && <Td />}
          {conBaseline && <Td />}
        </tr>
      </PieTabla>
    </Tabla>
  );
}
