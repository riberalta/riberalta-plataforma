import { Fragment } from "react";
import {
  CLASE_SUBTOTAL,
  CuerpoTabla,
  EncabezadoTabla,
  PieTabla,
  Tabla,
  Td,
  TdTotal,
  Th,
} from "@/components/ui/tabla";
import {
  subtotalesPorAnio,
  totalDeMeses,
  type Reconciliacion,
  type TotalDeMeses,
} from "@/lib/cobranza";
import { formatoEntero, formatoMes, formatoMoneda } from "@/lib/formato";
import type { MesDeCobranzaDelProyecto } from "@/lib/queries/lectura";

/**
 * Recibido por mes — task 006, tabla A.
 *
 * ---------------------------------------------------------------------------
 * 🚨 El renglón del pago sin unidad, y el pie que reconcilia
 * ---------------------------------------------------------------------------
 * Hay $1,000,000.00 que entraron el 21-feb-2024 y no están aplicados a ninguna
 * unidad. Ese millón es la razón de que el dashboard diga $227,393,628.03 de
 * cobrado y esta pantalla sume $228,393,628.03.
 *
 * Se enseña de dos formas y ninguna sobra: **el mes que lo contiene lo dice en
 * su propio renglón**, para que quien mire la tabla lo vea sin buscarlo; y **el
 * pie hace la cuenta completa**, para que quien compare las dos pantallas
 * entienda de dónde sale la diferencia en vez de encontrarse un descuadre.
 *
 * Esconderlo era la opción cómoda y es mentir por omisión. Con un riesgo de
 * proyecto que es de confianza y no técnico, que la aplicación te señale su
 * propia inconsistencia **es la demo**.
 *
 * ---------------------------------------------------------------------------
 * Las columnas cambian solas
 * ---------------------------------------------------------------------------
 * Sin plan de pagos cargado, la tabla es Mes · Pagos · Recibido. El día que la
 * contadora suba el plan, gana Programado y Diferencia y el banner desaparece —
 * sin tocar código, porque la condición es el dato (`hayPlanDePagos`), no una
 * bandera de configuración.
 */
export function TablaMeses({
  meses,
  reconciliacion,
  conPlan,
  filtrado,
}: {
  meses: readonly MesDeCobranzaDelProyecto[];
  /** Del proyecto entero, no de lo filtrado. Ver la banda. */
  reconciliacion: Reconciliacion;
  /**
   * ⚠️ Llega como prop y **no se calcula aquí**, que es lo que hacía antes.
   *
   * El componente recibe los meses ya filtrados, así que preguntarle a ese
   * subconjunto si hay plan de pagos daba una respuesta distinta de la del
   * banner, que mira el proyecto entero. El día que exista un plan que cubra
   * solo algunos meses, filtrar a uno sin plan colapsaba la tabla a tres
   * columnas mientras el banner ya había desaparecido — afirmando entre los dos
   * que aquí se ve programado cuando no se ve. Lo levantó el code review.
   */
  conPlan: boolean;
  /** Si hay filtros puestos, el pie tiene que decir de qué habla. */
  filtrado: boolean;
}) {
  const columnas = conPlan ? 5 : 3;
  // Task 055: subtotal por año y total de lo que se ve (con filtro, de lo filtrado).
  const total = totalDeMeses(meses);
  const subtotalDe = new Map(
    subtotalesPorAnio(meses).map((s) => [s.ultimoMes, s]),
  );

  // El subtotal pesa menos que el total: cifras en medium y etiqueta en tono
  // apagado; el pie (`PieTabla`) pone el semibold y el dorado (task 056).
  const renglonDeTotal = (
    etiqueta: string,
    t: TotalDeMeses,
    clase: string,
    esSubtotal = false,
  ) => (
    <tr className={`whitespace-nowrap ${clase}`}>
      <TdTotal subtotal={esSubtotal}>{etiqueta}</TdTotal>
      <Td className="num text-right">{formatoEntero(t.pagos)}</Td>
      {conPlan && <Td className="num text-right">{formatoMoneda(t.programado)}</Td>}
      <Td className="num text-right">{formatoMoneda(t.recibido)}</Td>
      {conPlan && (
        <Td
          className={`num text-right ${
            t.diferencia < 0 ? "text-destructive" : "text-success"
          }`}
        >
          {t.diferencia > 0 ? "+" : ""}
          {formatoMoneda(t.diferencia)}
        </Td>
      )}
    </tr>
  );

  return (
    <Tabla className="min-w-[560px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Mes</Th>
          <Th className="text-right">Pagos</Th>
          {conPlan && <Th className="text-right">Programado</Th>}
          <Th className="text-right">Recibido</Th>
          {conPlan && <Th className="text-right">Diferencia</Th>}
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {meses.flatMap((mes) => [
          <tr key={mes.mes} className="whitespace-nowrap">
            <Td className="num">{formatoMes(mes.mes)}</Td>
            <Td className="num text-right">{formatoEntero(mes.pagos)}</Td>
            {conPlan && (
              <Td className="num text-right">{formatoMoneda(mes.programado)}</Td>
            )}
            <Td className="num text-right">{formatoMoneda(mes.recibido)}</Td>
            {conPlan && (
              <Td
                className={`num text-right ${
                  mes.diferencia < 0 ? "text-destructive" : "text-success"
                }`}
              >
                {/*
                  Signo explícito además del color: el color solo no es
                  accesible, y un `+` delante de una diferencia positiva evita
                  que se lea como el total del mes.
                */}
                {mes.diferencia > 0 ? "+" : ""}
                {formatoMoneda(mes.diferencia)}
              </Td>
            )}
          </tr>,

          /*
            🚨 El renglón explícito, **del mes al que pertenece** y no del
            proyecto entero.

            Antes se pintaba una sola vez al final con la cifra global, y eso
            producía una mentira reproducible hoy: filtrando cualquier mes que no
            sea febrero de 2024, la tabla mostraba un renglón de ese mes seguido
            de "sin unidad asignada · $1,000,000" — dinero que no entró en el mes
            que se está viendo. Lo levantó el code review.

            La vista trae `pagos_sin_unidad` y `recibido_sin_unidad` por mes justo
            para esto. Va dentro del cuerpo y no en el pie porque **es dinero que
            entró**: sacarlo de la tabla sería volver a esconderlo, solo que más
            abajo.
          */
          mes.pagos_sin_unidad > 0 ? (
            <tr key={`${mes.mes}-sin-unidad`} className="whitespace-nowrap bg-warning/6">
              <Td className="pl-8 font-medium">
                Pagos sin unidad asignada
                <span className="ml-2 text-micro font-normal text-muted-foreground">
                  pendientes de identificar
                </span>
              </Td>
              <Td className="num text-right">
                {formatoEntero(mes.pagos_sin_unidad)}
              </Td>
              {conPlan && <Td className="num text-right">—</Td>}
              <Td className="num text-right">
                {formatoMoneda(mes.recibido_sin_unidad)}
              </Td>
              {conPlan && <Td className="num text-right">—</Td>}
            </tr>
          ) : null,

          subtotalDe.has(mes.mes) ? (
            <Fragment key={`${mes.mes}-subtotal`}>
              {renglonDeTotal(
                `Subtotal ${subtotalDe.get(mes.mes)?.anio}`,
                subtotalDe.get(mes.mes)!.total,
                CLASE_SUBTOTAL,
                true,
              )}
            </Fragment>
          ) : null,
        ])}
      </CuerpoTabla>

      <PieTabla>
        {renglonDeTotal(filtrado ? "Total de lo filtrado" : "Total", total, "")}
        {reconciliacion.hayDescuadre && (
          <tr>
            <Td colSpan={columnas} className="whitespace-normal font-normal">
              {/*
                La cuenta escrita con palabras y no solo con números: quien
                compara esta pantalla contra el dashboard necesita la frase, no
                la resta.
              */}
              <span className="text-nota">
                Recibido total{" "}
                <span className="num font-semibold">
                  {formatoMoneda(reconciliacion.recibido)}
                </span>{" "}
                = aplicado a unidades{" "}
                <span className="num font-semibold">
                  {formatoMoneda(reconciliacion.aplicado)}
                </span>{" "}
                + sin aplicar{" "}
                <span className="num font-semibold text-warning">
                  {formatoMoneda(reconciliacion.sinAplicar)}
                </span>
                .{" "}
                <span className="text-muted-foreground">
                  La tabla por unidad de abajo suma lo aplicado; la diferencia
                  son los pagos que todavía no tienen unidad asignada.
                  {/*
                    Con filtro puesto, la cuenta sigue siendo del proyecto
                    entero — es una afirmación sobre el proyecto, no sobre el
                    mes— y hay que decirlo, igual que la banda. Sin esta línea,
                    un pie con cifras de $228M al pie de una tabla de un solo
                    mes se lee como el total de ese mes.
                  */}
                  {filtrado
                    ? " Estas tres cifras son del proyecto completo, no de lo filtrado."
                    : ""}
                </span>
              </span>
            </Td>
          </tr>
        )}
      </PieTabla>
    </Tabla>
  );
}
