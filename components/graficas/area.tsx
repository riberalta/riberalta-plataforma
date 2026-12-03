import { useId } from "react";
import { MarcoGrafica } from "@/components/graficas/marco";
import {
  dominioDe,
  escalaLineal,
  indicesVisibles,
  marcas,
} from "@/lib/graficas/escala";
import { colorDeSerie, type Serie } from "@/lib/graficas/series";

export type PuntoDeArea = {
  /** Texto del eje X, ya formateado. */
  etiqueta: string;
  /** Ya calculado por la vista. `null` corta el relleno: no se interpola. */
  valor: number | null;
};

const ALTO = 200;
const MARGEN = { arriba: 12, abajo: 26, izquierda: 64, derecha: 28 } as const;
const ANCHO_LOGICO = 720;

/**
 * Una serie en área, con eje cero — capital acumulado (task 033 §7 Fase 2).
 * Mismo patrón que `Linea`, pero el relleno cierra contra la línea de cero en
 * vez de contra el fondo de la tarjeta: es lo que deja leer de un vistazo si
 * el acumulado está por arriba o por debajo de cero, no solo su forma.
 *
 * `dominioDe()` mete el cero al dominio por default (`incluirCero: true`),
 * así que la línea base siempre cae dentro del alto del SVG, nunca en un
 * borde — verificado en `lib/pruebas-graficas.ts` con un acumulado que nunca
 * cruza cero, el caso real de San Jerónimo hoy.
 */
export function Area({
  titulo,
  descripcion,
  puntos,
  serie = 2,
  formato,
  formatoEje,
  marcarPico,
  className,
}: {
  titulo: string;
  descripcion?: string;
  puntos: readonly PuntoDeArea[];
  serie?: Serie;
  formato: (valor: number | null) => string;
  /** Para las marcas del eje Y. Default: `formato`. */
  formatoEje?: (valor: number | null) => string;
  /** Marca el punto más bajo (el pico de exposición) con su valor. */
  marcarPico?: boolean;
  className?: string;
}) {
  const idTitulo = useId();
  const idDesc = useId();
  const formatoDeEje = formatoEje ?? formato;

  const dominio = dominioDe(puntos.map((p) => p.valor));
  const conValor = puntos.filter((p) => p.valor != null);
  const sinDato =
    conValor.length === 0 || dominio === null ? "Sin flujo que graficar todavía." : null;

  if (sinDato) {
    return <MarcoGrafica titulo={titulo} descripcion={descripcion} sinDato={sinDato} className={className} />;
  }

  const y = escalaLineal(dominio!, [ALTO - MARGEN.abajo, MARGEN.arriba]);
  const x = escalaLineal(
    [0, Math.max(1, puntos.length - 1)],
    [MARGEN.izquierda, ANCHO_LOGICO - MARGEN.derecha],
  );
  const yCero = y(0);
  const visibles = indicesVisibles(puntos.length, 8);
  const marcasY = marcas(dominio!, 4);
  const color = colorDeSerie(serie);

  // Un tramo por corrida de puntos consecutivos con valor — igual que
  // `Linea`, un `null` corta el relleno en vez de interpolar el hueco.
  const tramos: { indices: number[] }[] = [];
  let actual: number[] = [];
  puntos.forEach((p, i) => {
    if (p.valor == null) {
      if (actual.length > 1) tramos.push({ indices: actual });
      actual = [];
      return;
    }
    actual.push(i);
  });
  if (actual.length > 1) tramos.push({ indices: actual });

  let indicePico = -1;
  if (marcarPico) {
    puntos.forEach((p, i) => {
      if (p.valor == null) return;
      if (indicePico === -1 || p.valor! < puntos[indicePico].valor!) indicePico = i;
    });
  }
  const pico = indicePico >= 0 ? puntos[indicePico] : null;

  return (
    <MarcoGrafica titulo={titulo} descripcion={descripcion} className={className}>
      <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${ANCHO_LOGICO} ${ALTO}`}
        className="block h-auto w-full min-w-[36rem] text-muted-foreground sm:min-w-0"
        role="img"
        aria-labelledby={`${idTitulo} ${idDesc}`}
      >
        <title id={idTitulo}>{titulo}</title>
        <desc id={idDesc}>
          {conValor.length} puntos de {puntos.length}, de {formato(dominio![0])} a{" "}
          {formato(dominio![1])}
          {pico ? `; el más bajo: ${pico.etiqueta}, ${formato(pico.valor)}` : ""}.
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
              {formatoDeEje(m)}
            </text>
          </g>
        ))}

        {tramos.map(({ indices }, i) => {
          const arriba = indices.map((idx) => `${x(idx)},${y(puntos[idx].valor!)}`).join(" ");
          const abajo = [...indices]
            .reverse()
            .map((idx) => `${x(idx)},${yCero}`)
            .join(" ");
          return (
            <polygon
              key={i}
              points={`${arriba} ${abajo}`}
              fill={color}
              fillOpacity={0.18}
              stroke="none"
            />
          );
        })}

        {tramos.map(({ indices }, i) => (
          <polyline
            key={i}
            points={indices.map((idx) => `${x(idx)},${y(puntos[idx].valor!)}`).join(" ")}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}

        {pico && pico.valor != null && (
          <g>
            <circle cx={x(indicePico)} cy={y(pico.valor)} r={3} fill={color}>
              {/* Una sola cadena: React exige un hijo string único en <title> (task 034, ver dona.tsx). */}
              <title>{`${pico.etiqueta} · el más bajo: ${formato(pico.valor)}`}</title>
            </circle>
            <text
              x={x(indicePico)}
              y={y(pico.valor) - 8}
              textAnchor="middle"
              fontSize={11}
              fontWeight={600}
              fill={color}
              className="num"
            >
              {formato(pico.valor)}
            </text>
          </g>
        )}

        {puntos.map((p, i) =>
          visibles.has(i) ? (
            <text
              key={`x${i}`}
              x={x(i)}
              y={ALTO - MARGEN.abajo + 14}
              textAnchor="middle"
              fontSize={10}
              fill="currentColor"
            >
              {p.etiqueta}
            </text>
          ) : null,
        )}
      </svg>
      </div>
    </MarcoGrafica>
  );
}
