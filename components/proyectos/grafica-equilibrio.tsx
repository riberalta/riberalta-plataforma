import { useId } from "react";
import { MarcoGrafica } from "@/components/graficas/marco";
import { Mini } from "@/components/ui/mini";
import { formatoEntero, formatoMoneda, formatoMonedaKpi } from "@/lib/formato";
import { dominioDe, escalaLineal, marcas } from "@/lib/graficas/escala";
import { colorDeSerie, type Serie } from "@/lib/graficas/series";
import type {
  InventarioProyecto,
  ResumenProyecto,
  ValorProyecto,
} from "@/lib/queries/lectura";

const ALTO = 200;
const MARGEN = { arriba: 16, abajo: 26, izquierda: 64, derecha: 16 } as const;
const ANCHO_LOGICO = 640;

const SERIE_INGRESO: Serie = 5;
const SERIE_COSTO: Serie = 2;

const TITULO = "Punto de equilibrio · ingreso vs. costo total";

/**
 * Punto de equilibrio — task 033 §1 fila 21, §5. `<svg>` propio (patrón de
 * `components/graficas/linea.tsx`), no `Linea`: aquí solo hay dos puntos de
 * ingreso, una recta horizontal de costo y dos marcadores, no una serie de
 * varios puntos.
 *
 * La línea de "ingreso acumulado" va de `(0, 0)` a `(unidades_venta,
 * valor_total)` — dos puntos que la vista ya entrega (task 033 §4.2), sin
 * interpolación. El marcador de punto de equilibrio se dibuja en
 * `y = costo_total`, **no interpolado**: por definición del propio
 * break-even (`unidades_break_even = costo_total / precio_promedio_unidad`),
 * ese es exactamente el punto donde la recta de ingreso cruza la línea de
 * costo, así que la vista ya entrega las dos coordenadas por separado
 * (`unidades_break_even`, `costo_total`) sin que este componente calcule
 * nada para encontrar el cruce. El marcador "Hoy" es una referencia vertical
 * (unidades ya vendidas) y no se coloca sobre la recta: hacerlo exigiría
 * interpolar un punto que la vista no dio, justo lo que `Linea` evita al no
 * interpolar a través de un `null`.
 */
export function GraficaEquilibrio({
  resumen,
  inventario,
  valor,
}: {
  resumen: ResumenProyecto;
  inventario: InventarioProyecto;
  valor: ValorProyecto;
}) {
  const idTitulo = useId();
  const idDesc = useId();

  if (resumen.costo_total == null) {
    return <MarcoGrafica titulo={TITULO} sinDato="No disponible para tu rol." />;
  }
  if (resumen.unidades_break_even == null) {
    return <MarcoGrafica titulo={TITULO} sinDato="Sin datos de costo todavía." />;
  }
  // Un proyecto recién dado de alta —unidades sí, gastos y presupuesto no
  // (task 041, Rancho Las Águilas)— trae `costo_total = 0` y la vista
  // responde con break-even en 0 unidades: "ya se alcanzó". Es cierto por
  // vacuidad y falso para quien lo lee. Sin costo no hay punto de equilibrio
  // que pintar.
  if (resumen.costo_total === 0) {
    return <MarcoGrafica titulo={TITULO} sinDato="Sin costos cargados todavía." />;
  }

  const costoTotal = resumen.costo_total;
  const unidadesBreakEven = resumen.unidades_break_even;
  // `v_resumen_proyecto.costo_total` es el presupuesto cuando hay baseline y,
  // si no lo hay, lo erogado a la fecha (034:150-155). Son dos categorías
  // distintas —un compromiso y un actual parcial— y la etiqueta lo tiene que
  // decir: sin baseline, el "punto de equilibrio" se mide contra lo gastado
  // hasta hoy, no contra el costo del proyecto. Revisión pre-entrega, task 034.
  const etiquetaCosto = resumen.hay_baseline ? "Costo total (presupuesto)" : "Costo erogado a la fecha";
  const faltanTexto =
    resumen.faltan_para_break_even === 0
      ? "Ya se alcanzó"
      : formatoEntero(resumen.faltan_para_break_even);

  // `costoTotal` ya es un número aquí, y `dominioDe` siempre mete el cero:
  // el dominio nunca sale `null` en esta rama.
  const dominioY = dominioDe([0, valor.valor_total, costoTotal])!;
  const maxX = Math.max(inventario.unidades_venta, unidadesBreakEven);

  const escalaX = escalaLineal([0, maxX], [MARGEN.izquierda, ANCHO_LOGICO - MARGEN.derecha]);
  const escalaY = escalaLineal(dominioY, [ALTO - MARGEN.abajo, MARGEN.arriba]);
  const marcasY = marcas(dominioY, 4);

  const yCosto = escalaY(costoTotal);
  const xBreakEven = escalaX(unidadesBreakEven);
  const xHoy = escalaX(inventario.vendidas);

  return (
    <MarcoGrafica
      titulo={TITULO}
      leyenda={[
        { etiqueta: "Ingreso acumulado", serie: SERIE_INGRESO },
        { etiqueta: etiquetaCosto, serie: SERIE_COSTO },
      ]}
    >
      <div className="grid grid-cols-3 gap-4">
        <Mini etiqueta={etiquetaCosto} valor={formatoMoneda(costoTotal)} />
        <Mini etiqueta="Unidades a B/E" valor={formatoEntero(unidadesBreakEven)} />
        <Mini
          etiqueta="Faltan"
          valor={faltanTexto}
          acento={resumen.faltan_para_break_even === 0 ? "success" : undefined}
        />
      </div>

      <div className="mt-4 overflow-x-auto">
        <svg
          viewBox={`0 0 ${ANCHO_LOGICO} ${ALTO}`}
          className="block h-auto w-full min-w-[28rem] text-muted-foreground"
          role="img"
          aria-labelledby={`${idTitulo} ${idDesc}`}
        >
          <title id={idTitulo}>{TITULO}</title>
          <desc id={idDesc}>
            {etiquetaCosto} {formatoMoneda(costoTotal)}; punto de equilibrio en{" "}
            {formatoEntero(unidadesBreakEven)} unidades; hoy vendidas{" "}
            {formatoEntero(inventario.vendidas)} de {formatoEntero(inventario.unidades_venta)}.
          </desc>

          {marcasY.map((m) => (
            <g key={m}>
              <line
                x1={MARGEN.izquierda}
                x2={ANCHO_LOGICO - MARGEN.derecha}
                y1={escalaY(m)}
                y2={escalaY(m)}
                stroke="currentColor"
                strokeOpacity={0.12}
              />
              <text
                x={MARGEN.izquierda - 6}
                y={escalaY(m)}
                dy="0.35em"
                textAnchor="end"
                fontSize={10}
                fill="currentColor"
                className="num"
              >
                {formatoMonedaKpi(m)}
              </text>
            </g>
          ))}

          {/* Línea horizontal de costo total. */}
          <line
            x1={MARGEN.izquierda}
            x2={ANCHO_LOGICO - MARGEN.derecha}
            y1={yCosto}
            y2={yCosto}
            stroke={colorDeSerie(SERIE_COSTO)}
            strokeWidth={2}
            strokeDasharray="4 3"
          />

          {/* Línea de ingreso: (0, 0) a (unidades_venta, valor_total). */}
          {valor.valor_total != null && (
            <polyline
              points={`${escalaX(0)},${escalaY(0)} ${escalaX(inventario.unidades_venta)},${escalaY(valor.valor_total)}`}
              fill="none"
              stroke={colorDeSerie(SERIE_INGRESO)}
              strokeWidth={2}
              strokeLinecap="round"
            />
          )}

          {/* Marcador "Hoy": referencia vertical en unidades ya vendidas. */}
          <line
            x1={xHoy}
            x2={xHoy}
            y1={MARGEN.arriba}
            y2={ALTO - MARGEN.abajo}
            stroke="currentColor"
            strokeOpacity={0.35}
            strokeDasharray="2 3"
          />
          <text x={xHoy} y={MARGEN.arriba - 4} textAnchor="middle" fontSize={10} fill="currentColor">
            Hoy
          </text>

          {/* Marcador de punto de equilibrio, en (unidades_break_even, costo_total). */}
          <circle cx={xBreakEven} cy={yCosto} r={3.5} fill={colorDeSerie(SERIE_INGRESO)} />
          <text
            x={xBreakEven}
            y={yCosto - 8}
            textAnchor="middle"
            fontSize={10}
            fontWeight={600}
            fill={colorDeSerie(SERIE_INGRESO)}
          >
            B/E
          </text>

          <text x={MARGEN.izquierda} y={ALTO - MARGEN.abajo + 16} fontSize={10} fill="currentColor">
            0
          </text>
          <text
            x={ANCHO_LOGICO - MARGEN.derecha}
            y={ALTO - MARGEN.abajo + 16}
            textAnchor="end"
            fontSize={10}
            fill="currentColor"
            className="num"
          >
            {formatoEntero(maxX)} unidades
          </text>
        </svg>
      </div>

      <p className="mt-3 text-cuerpo text-foreground">
        {inventario.vendidas >= unidadesBreakEven ? (
          <>
            El proyecto ya superó su punto de equilibrio: vendidas{" "}
            <span className="num font-semibold text-primary">
              {formatoEntero(inventario.vendidas)}
            </span>{" "}
            de las{" "}
            <span className="num font-semibold text-primary">
              {formatoEntero(unidadesBreakEven)}
            </span>{" "}
            necesarias.
          </>
        ) : (
          <>
            Faltan{" "}
            <span className="num font-semibold text-primary">
              {formatoEntero(resumen.faltan_para_break_even)}
            </span>{" "}
            unidades para llegar al punto de equilibrio.
          </>
        )}
      </p>
    </MarcoGrafica>
  );
}
