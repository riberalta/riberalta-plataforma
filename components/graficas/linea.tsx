import { useId } from "react";
import { MarcoGrafica } from "@/components/graficas/marco";
import {
  dominioDe,
  escalaLineal,
  indicesVisibles,
  marcas,
} from "@/lib/graficas/escala";
import { colorDeSerie, type Serie } from "@/lib/graficas/series";

export type PuntoDeLinea = {
  /** Texto del eje X, ya formateado. */
  etiqueta: string;
  /** Ya calculado por la vista. `null` corta la línea: no se interpola. */
  valor: number | null;
};

const ALTO = 200;
// `derecha` deja sitio a la etiqueta del último punto ("100.00 %" a 11 px).
const MARGEN = { arriba: 12, abajo: 26, izquierda: 56, derecha: 68 } as const;
/** Ancho lógico del `viewBox` a ancho completo de tarjeta. */
const ANCHO_LOGICO = 720;
/**
 * Ancho lógico para una gráfica que vive a media columna (`lg:grid-cols-2`,
 * el mosaico de fases de la curva-S). Como el `<svg>` se estira al ancho
 * real, un `viewBox` de 720 a media columna encoge las letras del eje a
 * ~7 px; con 360 se ven del mismo tamaño que a ancho completo.
 */
const ANCHO_COMPACTO = 360;

/**
 * Una serie en línea — la curva-S de obra — task 027.
 *
 * Une con segmentos rectos solo puntos consecutivos con valor; un `null`
 * corta la línea en vez de inventar el tramo (no se interpola: eso sería
 * fabricar un dato). El último punto con valor lleva su número escrito.
 *
 * `dominioFijo` para porcentajes: `[0, 100]` — una curva-S siempre se lee
 * contra el 100 %, no contra "el máximo que llegó".
 */
export function Linea({
  titulo,
  descripcion,
  puntos,
  serie = 1,
  formato,
  formatoEje,
  dominioFijo,
  compacta = false,
  className,
}: {
  titulo: string;
  descripcion?: string;
  puntos: readonly PuntoDeLinea[];
  serie?: Serie;
  formato: (valor: number | null) => string;
  /** Para las marcas del eje Y, cuando `formato` es demasiado largo ("100.00 %"). Default: `formato`. */
  formatoEje?: (valor: number | null) => string;
  dominioFijo?: readonly [number, number];
  /** Para una gráfica a media columna: mismo alto, la mitad de ancho lógico. */
  compacta?: boolean;
  className?: string;
}) {
  const idTitulo = useId();
  const idDesc = useId();
  const anchoLogico = compacta ? ANCHO_COMPACTO : ANCHO_LOGICO;
  const formatoDeEje = formatoEje ?? formato;

  const dominio = dominioFijo ?? dominioDe(puntos.map((p) => p.valor));
  const conValor = puntos.filter((p) => p.valor != null);
  const sinDato =
    conValor.length === 0 || dominio === null ? "Sin cortes que graficar todavía." : null;

  if (sinDato) {
    return <MarcoGrafica titulo={titulo} descripcion={descripcion} sinDato={sinDato} className={className} />;
  }

  const y = escalaLineal(dominio!, [ALTO - MARGEN.abajo, MARGEN.arriba]);
  const x = escalaLineal(
    [0, Math.max(1, puntos.length - 1)],
    [MARGEN.izquierda, anchoLogico - MARGEN.derecha],
  );
  const visibles = indicesVisibles(puntos.length, compacta ? 4 : 8);
  const marcasY = marcas(dominio!, 4);
  const color = colorDeSerie(serie);

  // Tramos: se parte la polilínea en cada `null`.
  const tramos: string[] = [];
  let actual: string[] = [];
  puntos.forEach((p, i) => {
    if (p.valor == null) {
      if (actual.length > 1) tramos.push(actual.join(" "));
      actual = [];
      return;
    }
    actual.push(`${x(i)},${y(p.valor)}`);
  });
  if (actual.length > 1) tramos.push(actual.join(" "));

  let ultimoIndice = -1;
  puntos.forEach((p, i) => {
    if (p.valor != null) ultimoIndice = i;
  });
  const ultimo = ultimoIndice >= 0 ? puntos[ultimoIndice] : null;

  return (
    <MarcoGrafica titulo={titulo} descripcion={descripcion} className={className}>
      {/*
        En pantallas chicas el <svg> no se encoge hasta volver ilegible el
        texto del eje: conserva un ancho mínimo y la tarjeta se desplaza en
        horizontal — la regla del proyecto para todo contenido ancho.
      */}
      <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${anchoLogico} ${ALTO}`}
        className={compacta ? "block h-auto w-full min-w-[20rem] text-muted-foreground sm:min-w-0" : "block h-auto w-full min-w-[36rem] text-muted-foreground sm:min-w-0"}
        role="img"
        aria-labelledby={`${idTitulo} ${idDesc}`}
      >
        <title id={idTitulo}>{titulo}</title>
        <desc id={idDesc}>
          {conValor.length} puntos de {puntos.length}
          {ultimo ? `; último: ${ultimo.etiqueta}, ${formato(ultimo.valor)}` : ""}.
        </desc>

        {marcasY.map((m) => (
          <g key={m}>
            <line
              x1={MARGEN.izquierda}
              x2={anchoLogico - MARGEN.derecha}
              y1={y(m)}
              y2={y(m)}
              stroke="currentColor"
              strokeOpacity={0.15}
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

        {tramos.map((tramo, i) => (
          <polyline
            key={i}
            points={tramo}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}

        {puntos.map((p, i) =>
          p.valor == null ? null : (
            <circle key={i} cx={x(i)} cy={y(p.valor)} r={2.5} fill={color}>
              {/* Una sola cadena: React exige un hijo string único en <title> (task 034, ver dona.tsx). */}
              <title>{`${p.etiqueta}: ${formato(p.valor)}`}</title>
            </circle>
          ),
        )}

        {ultimo && ultimo.valor != null && (
          <text
            x={x(ultimoIndice) + 6}
            y={y(ultimo.valor)}
            dy="0.35em"
            fontSize={11}
            fontWeight={600}
            fill={color}
            className="num"
          >
            {formato(ultimo.valor)}
          </text>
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
