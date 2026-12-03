import type { ReactNode } from "react";
import { GraficaAmpliable } from "@/components/graficas/ampliable";
import { cn } from "@/lib/cn";
import { colorDeSerie, type Serie } from "@/lib/graficas/series";

/**
 * El marco común de toda gráfica — task 027.
 *
 * Una gráfica de este producto es un `<figure>` con título, una descripción
 * opcional, la figura misma y su leyenda. **El color nunca es el único
 * portador del dato**: cada componente escribe el número junto a la forma,
 * y la leyenda nombra cada serie con texto. Es la misma regla de
 * `components/egresos/barra-porcentaje.tsx`, ahora para todas.
 *
 * `sinDato` es el estado vacío: cuando la vista no devolvió nada, se dice
 * "sin dato" y no se pinta un eje vacío ni una barra en cero — mismo
 * criterio que `v_pyl` (null, no cero fabricado).
 *
 * Con dato, el marco se puede ampliar (task 043): botón "Ampliar" y clic
 * sobre la gráfica abren un diálogo grande — ver `ampliable.tsx`.
 */
export function MarcoGrafica({
  titulo,
  descripcion,
  leyenda,
  sinDato,
  className,
  children,
}: {
  titulo: string;
  descripcion?: string;
  leyenda?: readonly { etiqueta: string; serie: Serie }[];
  /** Texto del estado vacío. Cuando viene, no se pinta `children`. */
  sinDato?: string | null;
  className?: string;
  children?: ReactNode;
}) {
  // Sin dato no hay nada que ampliar: el estado vacío se queda como tarjeta
  // fija, sin botón ni clic (task 043).
  if (sinDato) {
    return (
      <figure className={cn("tarjeta-premium rounded-card border bg-card p-5 shadow-[var(--shadow)]", className)}>
        <figcaption className="mb-3">
          <p className="text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
            {titulo}
          </p>
          {descripcion && (
            <p className="mt-0.5 text-nota text-muted-foreground">{descripcion}</p>
          )}
        </figcaption>
        <p className="text-nota text-muted-foreground">{sinDato}</p>
      </figure>
    );
  }

  const pie =
    leyenda && leyenda.length > 0 ? (
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-nota text-muted-foreground">
        {leyenda.map((item) => (
          <li key={item.etiqueta} className="flex items-center gap-1.5">
            <PuntoDeSerie serie={item.serie} />
            {item.etiqueta}
          </li>
        ))}
      </ul>
    ) : null;

  // Con dato, toda gráfica se puede ampliar a un diálogo grande (task 043).
  // `GraficaAmpliable` es cliente; este marco sigue siendo de servidor y le
  // pasa la gráfica y la leyenda ya renderizadas.
  return (
    <GraficaAmpliable titulo={titulo} descripcion={descripcion} pie={pie} className={className}>
      {children}
    </GraficaAmpliable>
  );
}

/** El punto de color de una serie, para leyendas y etiquetas. */
export function PuntoDeSerie({ serie }: { serie: Serie }) {
  return (
    <span
      aria-hidden
      className="inline-block size-2 shrink-0 rounded-full"
      style={{ background: colorDeSerie(serie) }}
    />
  );
}
