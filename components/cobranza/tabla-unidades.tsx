import Link from "next/link";
import {
  CuerpoTabla,
  EncabezadoTabla,
  PieTabla,
  Tabla,
  Td,
  TdTotal,
  Th,
} from "@/components/ui/tabla";
import { EnlaceUnidad, rutaDeUnidad } from "@/components/ui/enlace-unidad";
import {
  claseDeDiferencia,
  hayEspecie,
  esSobrepago,
  totalDeUnidades,
  type ClaseDeDiferencia,
} from "@/lib/cobranza";
import { GUION, formatoMoneda, formatoPorcentaje } from "@/lib/formato";
import type { UnidadDeCobranza } from "@/lib/queries/lectura";

/**
 * Avance por unidad — task 006, tabla B. Task 057: contrato vs pagado.
 *
 * ---------------------------------------------------------------------------
 * 🚨 Un negativo aquí NO es una deuda
 * ---------------------------------------------------------------------------
 * Cinco unidades tienen `por_cobrar` negativo —la mayor, P1-05, con
 * −$7,249,469.00—. Eso es **sobrepago**: pagaron de más. Pintarlo con el color
 * de "debe" invertiría el significado del renglón más llamativo de la tabla, y
 * en una pantalla de cobranza eso no es un detalle de estilo: es decirle al
 * cliente que le deben cuando le sobra.
 *
 * Por eso va con `success` y con el signo explícito, y el avance **no se trunca
 * a 100 %**: un 191 % dice exactamente lo que pasó.
 *
 * ---------------------------------------------------------------------------
 * Atraso / adelanto (task 057) es OTRA pregunta que "por cobrar"
 * ---------------------------------------------------------------------------
 * "Por cobrar" es lo que falta del precio. "Debía a hoy" es lo que el
 * calendario pactado ya tenía vencido, y "Atraso / adelanto" es cobrado menos
 * eso. Una unidad puede deber $3 M del precio e ir al corriente, porque ese
 * dinero todavía no vence. Aquí sí un negativo es atraso (rojo) y un positivo
 * adelanto (verde): el signo lo decide `claseDeDiferencia()`, en `lib/`, para
 * que la regla no viva en el componente. Sin plan de pagos cargado sale guion,
 * no cero: un cero afirmaría "al corriente" sobre una unidad de la que no se
 * sabe nada.
 *
 * ---------------------------------------------------------------------------
 * Las unidades disponibles no están, y no es un filtro cosmético
 * ---------------------------------------------------------------------------
 * Las quita `conVentaRegistrada()` antes de llegar aquí. En una unidad que nadie
 * ha comprado, el "por cobrar" es el precio de lista completo, y sumado en la
 * cabeza de quien mira convierte inventario sin vender en cartera vencida.
 *
 * La fila entera es un `<Link>` al detalle del task 005: una ruta, dos módulos,
 * sin estado duplicado.
 */

const SIN_PLAN = "Sin plan de pagos cargado";

const CLASE_CSS: Record<ClaseDeDiferencia, string> = {
  atraso: "text-destructive",
  adelanto: "text-success",
  al_corriente: "text-muted-foreground",
  sin_plan: "",
};

function CeldaDiferencia({ diferencia }: { diferencia: number | null }) {
  const clase = claseDeDiferencia(diferencia);
  const texto =
    clase === "sin_plan" || diferencia === null
      ? GUION
      : clase === "al_corriente"
        ? "Al corriente"
        : clase === "adelanto"
          ? `+${formatoMoneda(diferencia)}`
          : formatoMoneda(diferencia);

  return (
    <Td
      className={`num text-right ${CLASE_CSS[clase]}`}
      title={clase === "sin_plan" ? SIN_PLAN : undefined}
    >
      {texto}
    </Td>
  );
}

export function TablaUnidades({
  unidades,
  proyectoId,
  filtrado,
}: {
  unidades: readonly UnidadDeCobranza[];
  proyectoId: string;
  /** Con búsqueda puesta, el pie dice que es el total de lo filtrado. */
  filtrado: boolean;
}) {
  // Task 055: total de las unidades que se ven. Sin avance %: sería una métrica
  // nueva, no una suma.
  const total = totalDeUnidades(unidades);
  // Migración 050: la columna solo aparece si alguna unidad recibió especie.
  const conEspecie = hayEspecie(unidades);

  return (
    <div className="space-y-2">
      <Tabla className="min-w-[1080px]">
        <EncabezadoTabla>
          <tr className="whitespace-nowrap border-b">
            <Th>Unidad</Th>
            <Th>Cliente</Th>
            <Th>Contrato</Th>
            <Th className="text-right">Precio lista</Th>
            <Th className="text-right">Cobrado</Th>
            {conEspecie && <Th className="text-right">En especie</Th>}
            <Th className="text-right">Debía a hoy</Th>
            <Th className="text-right">Atraso / adelanto</Th>
            <Th className="text-right">Por cobrar</Th>
            <Th className="text-right">Avance</Th>
          </tr>
        </EncabezadoTabla>

        <CuerpoTabla>
          {unidades.map((unidad) => {
            const sobrepago = esSobrepago(unidad.por_cobrar);

            return (
              <tr key={unidad.unidad_venta_id} className="whitespace-nowrap">
                <Td className="font-medium">
                  <Link
                    href={rutaDeUnidad(proyectoId, unidad.unidad_venta_id)}
                    className="rounded-[2px] underline-offset-4 transition-colors hover:text-primary hover:underline"
                  >
                    {unidad.etiqueta}
                    {/*
                      Las unidades fusionadas —PB-03+04, PH-03+04— llevan marca y
                      **no se aplanan**: son una venta sobre dos unidades físicas,
                      y partirlas inventaría dos ventas que no existen.
                    */}
                    {unidad.unidades_fisicas > 1 && (
                      <span
                        className="ml-1.5 text-muted-foreground"
                        title={`${unidad.unidades_fisicas} unidades físicas`}
                      >
                        ⧉
                      </span>
                    )}
                  </Link>
                </Td>
                <Td className="text-muted-foreground">
                  {/* Task 043: el nombre del comprador también lleva al
                      detalle de su unidad — no hay página de cliente. */}
                  {unidad.cliente ? (
                    <EnlaceUnidad
                      proyectoId={proyectoId}
                      unidadVentaId={unidad.unidad_venta_id}
                      fueraDelTabulador
                    >
                      {unidad.cliente}
                    </EnlaceUnidad>
                  ) : (
                    GUION
                  )}
                </Td>
                <Td>
                  {/* Task 057: "Sí" lleva al expediente de la unidad, donde
                      está el PDF del contrato. */}
                  {unidad.tiene_contrato ? (
                    <Link
                      href={`${rutaDeUnidad(proyectoId, unidad.unidad_venta_id)}#expediente`}
                      className="rounded-[2px] underline-offset-4 transition-colors hover:text-primary hover:underline"
                      title="Ver el contrato en el expediente"
                    >
                      Sí
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">{GUION}</span>
                  )}
                </Td>
                <Td className="num text-right">
                  {unidad.precio_lista === null
                    ? GUION
                    : formatoMoneda(unidad.precio_lista)}
                </Td>
                <Td className="num text-right">{formatoMoneda(unidad.cobrado)}</Td>
                {conEspecie && (
                  <Td className="num text-right">
                    {unidad.cobrado_especie > 0 ? formatoMoneda(unidad.cobrado_especie) : GUION}
                  </Td>
                )}
                <Td
                  className="num text-right"
                  title={unidad.debia_a_hoy === null ? SIN_PLAN : undefined}
                >
                  {unidad.debia_a_hoy === null
                    ? GUION
                    : formatoMoneda(unidad.debia_a_hoy)}
                </Td>
                <CeldaDiferencia diferencia={unidad.diferencia} />
                <Td
                  className={`num text-right ${sobrepago ? "text-success" : ""}`}
                  title={sobrepago ? "Pagó de más" : undefined}
                >
                  {unidad.por_cobrar === null
                    ? GUION
                    : formatoMoneda(unidad.por_cobrar)}
                </Td>
                <Td
                  className={`num text-right ${sobrepago ? "text-success" : ""}`}
                >
                  {/*
                    Sin precio de lista no hay proporción que calcular y sale
                    guion, no 0 %: un cero afirmaría que no se ha cobrado nada.
                  */}
                  {unidad.avance_pct === null
                    ? GUION
                    : formatoPorcentaje(unidad.avance_pct)}
                </Td>
              </tr>
            );
          })}
        </CuerpoTabla>

        <PieTabla>
          <tr className="whitespace-nowrap">
            <TdTotal>{filtrado ? "Total de lo filtrado" : "Total"}</TdTotal>
            <Td className="font-normal text-muted-foreground">
              {unidades.length} {unidades.length === 1 ? "unidad" : "unidades"}
            </Td>
            <Td />
            <Td className="num text-right">
              {total.precio_lista === null ? GUION : formatoMoneda(total.precio_lista)}
            </Td>
            <Td className="num text-right">{formatoMoneda(total.cobrado)}</Td>
            {conEspecie && (
              <Td className="num text-right">{formatoMoneda(total.cobrado_especie)}</Td>
            )}
            <Td
              className="num text-right"
              title={total.debia_a_hoy === null ? SIN_PLAN : undefined}
            >
              {total.debia_a_hoy === null ? GUION : formatoMoneda(total.debia_a_hoy)}
            </Td>
            <Td className="num text-right">
              {/* El atraso solo suma las atrasadas, y el adelanto va aparte y
                  en verde: uno no tapa al otro. */}
              {total.atraso > 0 ? (
                <span className="text-destructive">
                  {formatoMoneda(-total.atraso)} atraso
                </span>
              ) : total.debia_a_hoy === null ? (
                GUION
              ) : (
                <span className="text-muted-foreground">Sin atraso</span>
              )}
              {total.adelanto > 0 && (
                <span className="block text-micro font-normal text-success">
                  +{formatoMoneda(total.adelanto)} adelanto
                </span>
              )}
            </Td>
            <Td className="num text-right">
              {total.por_cobrar === null ? GUION : formatoMoneda(total.por_cobrar)}
              {/* Aparte y en verde, como en los renglones: un sobrepago no
                  abona a la deuda de otra unidad. */}
              {total.sobrepagos > 0 && (
                <span className="block text-micro font-normal text-success">
                  + {formatoMoneda(total.sobrepagos)} pagado de más
                </span>
              )}
            </Td>
            <Td />
          </tr>
        </PieTabla>
      </Tabla>

      <p className="text-nota text-muted-foreground">
        Debía a hoy = pagos del calendario pactado con fecha vencida. Atraso en
        rojo, adelanto en verde. El total de atraso solo suma unidades
        atrasadas.
      </p>
    </div>
  );
}
