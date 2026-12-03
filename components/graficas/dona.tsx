import { useId } from "react";
import { MarcoGrafica } from "@/components/graficas/marco";
import { segmentosDeDona } from "@/lib/graficas/escala";
import { colorDeSerie, serieN } from "@/lib/graficas/series";

const RADIO = 70;
const GROSOR = 26;
const CENTRO = 90;
const ALTO_SVG = CENTRO * 2;

/** Un punto sobre el círculo de radio `r`, para el arco en grados-desde-arriba. */
function puntoEnCirculo(gradoDesdeArriba: number, r: number) {
  const rad = ((gradoDesdeArriba - 90) * Math.PI) / 180;
  return { x: CENTRO + r * Math.cos(rad), y: CENTRO + r * Math.sin(rad) };
}

/**
 * El `d` de un `<path>` de anillo (arco relleno con `stroke`) entre dos
 * grados. Un arco SVG no puede dibujar el círculo completo —el punto de
 * inicio y el de fin coincidirían y el arco desaparece—, así que una sola
 * partida con el 100 % del presupuesto (`anguloFin - anguloInicio === 360`)
 * se recorta a 359.9°: un pixel de diferencia invisible al ojo, y la única
 * forma de que ese caso real se siga viendo como dona y no como nada.
 */
function arcoAnillo(anguloInicio: number, anguloFin: number): string {
  const fin = anguloFin - anguloInicio >= 360 ? anguloInicio + 359.9 : anguloFin;
  const grandeArco = fin - anguloInicio > 180 ? 1 : 0;
  const p0 = puntoEnCirculo(anguloInicio, RADIO);
  const p1 = puntoEnCirculo(fin, RADIO);
  return `M ${p0.x} ${p0.y} A ${RADIO} ${RADIO} 0 ${grandeArco} 1 ${p1.x} ${p1.y}`;
}

/**
 * Presupuesto por partida en dona — task 033 §7 Fase 2. `<svg>` propio, sin
 * librería (decisión del task 027). Un `<path>` con `stroke` grueso por
 * segmento en vez de un `<circle>` con `stroke-dasharray`: da un `d` legible
 * y evita el desfase de 90° que `stroke-dasharray` obliga a corregir con
 * `transform`.
 *
 * `total` lo entrega quien llama (`v_resumen_proyecto.costo_total`) — esta
 * gráfica no suma los valores para obtenerlo, ver `segmentosDeDona()`.
 */
export function Dona({
  titulo,
  descripcion,
  valores,
  total,
  formatoValor,
  formatoTotal,
  className,
}: {
  titulo: string;
  descripcion?: string;
  valores: readonly { etiqueta: string; valor: number }[];
  /** Ya calculado por la vista, no re-sumado aquí. `null`/`≤0` → sin dato. */
  total: number | null;
  formatoValor: (valor: number) => string;
  /** Para el número al centro de la dona. Default: `formatoValor`. */
  formatoTotal?: (valor: number) => string;
  className?: string;
}) {
  const idTitulo = useId();
  const idDesc = useId();
  const conValor = valores.filter((v) => v.valor > 0);
  const sinDato =
    total == null || total <= 0 || conValor.length === 0
      ? "Sin presupuesto cargado todavía."
      : null;

  if (sinDato) {
    return <MarcoGrafica titulo={titulo} descripcion={descripcion} sinDato={sinDato} className={className} />;
  }

  const segmentos = segmentosDeDona(valores, total!);
  const conArco = segmentos.filter((s) => s.anguloFin > s.anguloInicio);
  const formatoDeTotal = formatoTotal ?? formatoValor;
  const leyenda = segmentos.map((s, i) => ({
    etiqueta: `${s.etiqueta} · ${formatoValor(s.valor)}`,
    serie: serieN(i),
  }));

  return (
    <MarcoGrafica
      titulo={titulo}
      descripcion={descripcion}
      leyenda={leyenda}
      className={className}
    >
      <svg
        viewBox={`0 0 ${ALTO_SVG} ${ALTO_SVG}`}
        className="mx-auto block h-auto w-full max-w-[220px] text-muted-foreground"
        role="img"
        aria-labelledby={`${idTitulo} ${idDesc}`}
      >
        <title id={idTitulo}>{titulo}</title>
        <desc id={idDesc}>
          {segmentos.length} partidas, total {formatoDeTotal(total!)}:{" "}
          {segmentos.map((s) => `${s.etiqueta} ${formatoValor(s.valor)}`).join(", ")}.
        </desc>

        <circle
          cx={CENTRO}
          cy={CENTRO}
          r={RADIO}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.12}
          strokeWidth={GROSOR}
        />

        {conArco.map((s) => {
          // El color tiene que ser el de la posición en `segmentos` (el
          // orden de la leyenda), no el índice sobre `conArco` — un segmento
          // en cero, filtrado aquí, no debe correr el color de los que siguen.
          const indiceReal = segmentos.indexOf(s);
          return (
            <path
              key={s.etiqueta}
              d={arcoAnillo(s.anguloInicio, s.anguloFin)}
              fill="none"
              stroke={colorDeSerie(serieN(indiceReal))}
              strokeWidth={GROSOR}
            >
              {/*
                Una sola cadena, no JSX mezclado: React exige que el hijo de
                <title> sea un string único, y el arreglo de seis nodos que
                dejaba `{a}: {b} ({c}%)` reventaba la hidratación del resumen
                completo en producción (el árbol se regeneraba en el cliente).
                Encontrado en la revisión pre-entrega, task 034, 7-sep-2026.
              */}
              <title>{`${s.etiqueta}: ${formatoValor(s.valor)} (${(s.fraccion * 100).toFixed(1)}%)`}</title>
            </path>
          );
        })}

        <text
          x={CENTRO}
          y={CENTRO - 6}
          textAnchor="middle"
          fontSize={9}
          fill="currentColor"
          className="uppercase tracking-[.08em]"
        >
          Total
        </text>
        <text
          x={CENTRO}
          y={CENTRO + 10}
          textAnchor="middle"
          fontSize={13}
          fontWeight={600}
          fill="currentColor"
          className="num"
        >
          {formatoDeTotal(total!)}
        </text>
      </svg>
    </MarcoGrafica>
  );
}
