import { MarcoGrafica, PuntoDeSerie } from "@/components/graficas/marco";
import { proporcionPct } from "@/lib/graficas/escala";
import { colorDeSerie, type Serie } from "@/lib/graficas/series";

export type SegmentoApilado = {
  etiqueta: string;
  /** Ya calculado por la vista. `null` es "sin dato", no cero. */
  valor: number | null;
  serie: Serie;
};

/**
 * Una barra horizontal partida en segmentos — "vendido vs por vender",
 * "cobrado vs por cobrar" — task 027.
 *
 * Recibe el **total** de la vista (`valor_total`), no lo suma de los
 * segmentos: la única aritmética aquí es `valor / total` para el ancho
 * (`proporcionPct`, presentación). Si el total no viene o no es positivo,
 * no hay barra: "sin dato".
 *
 * Es HTML/CSS y no `<svg>` a propósito: una barra de proporciones es un
 * `flex` con anchos en porcentaje, responsive gratis, y el texto de cada
 * segmento se lee y se selecciona como texto normal.
 */
export function BarraApilada({
  titulo,
  descripcion,
  segmentos,
  total,
  formato,
  className,
}: {
  titulo: string;
  descripcion?: string;
  segmentos: readonly SegmentoApilado[];
  total: number | null;
  formato: (valor: number | null) => string;
  className?: string;
}) {
  const conValor = segmentos.filter((s) => s.valor != null);
  const sinDato =
    total == null || total <= 0 || conValor.length === 0
      ? "Sin dato para esta barra todavía."
      : null;

  return (
    <MarcoGrafica titulo={titulo} descripcion={descripcion} sinDato={sinDato} className={className}>
      <div
        className="flex h-3 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${titulo}: ${segmentos.map((s) => `${s.etiqueta} ${formato(s.valor)}`).join(", ")}`}
      >
        {segmentos.map((s) => {
          const pct = proporcionPct(s.valor, total);
          if (pct == null || pct === 0) return null;
          return (
            <div
              key={s.etiqueta}
              className="h-full"
              style={{ width: `${pct}%`, background: colorDeSerie(s.serie) }}
              title={`${s.etiqueta}: ${formato(s.valor)}`}
            />
          );
        })}
      </div>

      <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
        {segmentos.map((s) => (
          <div key={s.etiqueta} className="flex items-baseline justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-nota text-muted-foreground">
              <PuntoDeSerie serie={s.serie} />
              {s.etiqueta}
            </dt>
            <dd className="num text-dato text-foreground">{formato(s.valor)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-2 border-t pt-1 sm:col-span-2">
          <dt className="text-nota text-muted-foreground">Total</dt>
          <dd className="num text-dato font-medium text-foreground">{formato(total)}</dd>
        </div>
      </dl>
    </MarcoGrafica>
  );
}
