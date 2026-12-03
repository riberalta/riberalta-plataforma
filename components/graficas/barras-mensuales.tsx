import { useId } from "react";
import { MarcoGrafica } from "@/components/graficas/marco";
import {
  dominioDe,
  escalaLineal,
  indicesVisibles,
  marcas,
} from "@/lib/graficas/escala";
import { colorDeSerie, type Serie } from "@/lib/graficas/series";

export type ColumnaMensual = {
  /** Texto del eje X, ya formateado ("oct 2026"). */
  etiqueta: string;
  /** Un valor por serie; el orden de las series lo da `series`. `null` = sin barra. */
  valores: readonly (number | null)[];
};

const ALTO = 220;
// `derecha` deja sitio a la última etiqueta del eje X, que va centrada bajo
// su columna y sin esto se salía del `viewBox` ("mar 202…").
const MARGEN = { arriba: 8, abajo: 26, izquierda: 64, derecha: 28 } as const;
const ANCHO_LOGICO = 720;

/**
 * Barras verticales por mes, **agrupadas** (una barra por serie, lado a
 * lado), con eje cero para positivos y negativos — task 027.
 *
 * ---------------------------------------------------------------------------
 * Por qué agrupadas y no apiladas
 * ---------------------------------------------------------------------------
 * Apilar los conceptos de un mes obliga a sumar sus montos para saber
 * cuánto mide la columna — y "el total del mes" es exactamente la cifra que
 * `v_flujo_mensual` no trae y que la regla 2 prohíbe fabricar aquí (task
 * 013: `/flujo` va sin columna de total a propósito). Agrupadas, el eje
 * sale del mayor y el menor valor **individual** (`dominioDe`), sin sumar
 * nada. Si algún día hace falta el neto del mes, es una columna en la vista.
 *
 * `<svg>` con `viewBox` y `width: 100%`: se estira al ancho de su tarjeta y
 * se encoge en móvil sin código. Las etiquetas del eje X se ralean con
 * `indicesVisibles` para que 30 meses no se encimen.
 */
export function BarrasMensuales({
  titulo,
  descripcion,
  columnas,
  series,
  formatoEje,
  formatoValor,
  className,
}: {
  titulo: string;
  descripcion?: string;
  columnas: readonly ColumnaMensual[];
  series: readonly { etiqueta: string; serie: Serie }[];
  /** Compacto, para las marcas del eje Y (`formatoMonedaKpi`). */
  formatoEje: (valor: number | null) => string;
  /** Exacto, para el `<title>` de cada barra (`formatoMoneda`). */
  formatoValor: (valor: number | null) => string;
  className?: string;
}) {
  const idTitulo = useId();
  const idDesc = useId();

  const dominio = dominioDe(columnas.flatMap((c) => c.valores));
  const sinDato =
    columnas.length === 0 || dominio === null ? "Sin movimientos que graficar todavía." : null;

  if (sinDato) {
    return <MarcoGrafica titulo={titulo} descripcion={descripcion} sinDato={sinDato} className={className} />;
  }

  const y = escalaLineal(dominio!, [ALTO - MARGEN.abajo, MARGEN.arriba]);
  const yCero = y(0);
  const anchoUtil = ANCHO_LOGICO - MARGEN.izquierda - MARGEN.derecha;
  const anchoColumna = anchoUtil / Math.max(1, columnas.length);
  const hueco = anchoColumna * 0.2;
  const anchoBarra = Math.max(1, (anchoColumna - hueco) / Math.max(1, series.length));
  const visibles = indicesVisibles(columnas.length, 8);
  const marcasY = marcas(dominio!, 4);

  return (
    <MarcoGrafica
      titulo={titulo}
      descripcion={descripcion}
      leyenda={series}
      className={className}
    >
      {/*
        En pantallas chicas el <svg> no se encoge hasta volver ilegible el
        texto del eje: conserva un ancho mínimo y la tarjeta se desplaza en
        horizontal — la regla del proyecto para todo contenido ancho.
      */}
      <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${ANCHO_LOGICO} ${ALTO}`}
        className="block h-auto w-full min-w-[36rem] text-muted-foreground sm:min-w-0"
        role="img"
        aria-labelledby={`${idTitulo} ${idDesc}`}
      >
        <title id={idTitulo}>{titulo}</title>
        <desc id={idDesc}>
          {columnas.length} meses, {series.map((s) => s.etiqueta).join(", ")}. Eje de{" "}
          {formatoEje(dominio![0])} a {formatoEje(dominio![1])}.
        </desc>

        {marcasY.map((m) => (
          <g key={m}>
            <line
              x1={MARGEN.izquierda}
              x2={ANCHO_LOGICO - MARGEN.derecha}
              y1={y(m)}
              y2={y(m)}
              stroke="currentColor"
              strokeOpacity={m === 0 ? 0.6 : 0.15}
            />
            <text
              x={MARGEN.izquierda - 6}
              y={y(m)}
              dy="0.35em"
              textAnchor="end"
              fontSize={10}
              fill="currentColor"
              className="num"
            >
              {formatoEje(m)}
            </text>
          </g>
        ))}

        {columnas.map((columna, i) => {
          const x0 = MARGEN.izquierda + i * anchoColumna + hueco / 2;
          return (
            <g key={columna.etiqueta + i}>
              {columna.valores.map((valor, j) => {
                if (valor == null) return null;
                const serie = series[j];
                if (!serie) return null;
                const yValor = y(valor);
                const alto = Math.abs(yValor - yCero);
                return (
                  <rect
                    key={j}
                    x={x0 + j * anchoBarra}
                    y={Math.min(yValor, yCero)}
                    width={anchoBarra}
                    height={Math.max(alto, valor === 0 ? 0 : 1)}
                    fill={colorDeSerie(serie.serie)}
                    rx={1}
                  >
                    {/* Una sola cadena: React exige un hijo string único en <title> (task 034, ver dona.tsx). */}
                    <title>{`${columna.etiqueta} · ${serie.etiqueta}: ${formatoValor(valor)}`}</title>
                  </rect>
                );
              })}
              {visibles.has(i) && (
                <text
                  x={x0 + (anchoColumna - hueco) / 2}
                  y={ALTO - MARGEN.abajo + 14}
                  textAnchor="middle"
                  fontSize={10}
                  fill="currentColor"
                >
                  {columna.etiqueta}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      </div>
    </MarcoGrafica>
  );
}
