import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const coloresDeAcento = {
  1: "bg-chart-1",
  2: "bg-chart-2",
  3: "bg-chart-3",
  4: "bg-chart-4",
  5: "bg-chart-5",
  6: "bg-chart-6",
  7: "bg-chart-7",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
} as const;

const coloresTextoDeAcento = {
  1: "text-chart-1",
  2: "text-chart-2",
  3: "text-chart-3",
  4: "text-chart-4",
  5: "text-chart-5",
  6: "text-chart-6",
  7: "text-chart-7",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
} as const;

/** Las siete series de gráfica. Mismo tipo que `lib/graficas/series.ts`. */
export type Serie = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/**
 * Un acento de color para un KPI: una serie de gráfica, o un semáforo
 * (`success`/`warning`/`destructive`) cuando el número es un juicio, no una
 * cantidad — task 033, resumen estilo Águilas.
 */
export type Acento = keyof typeof coloresDeAcento;

export function TarjetaKpi({
  etiqueta,
  valor,
  unidad,
  contexto,
  tendencia,
  acento,
  icono,
  exacto,
  className,
}: {
  etiqueta: string;
  /** Ya formateado. La tarjeta no calcula ni redondea. */
  valor: string;
  unidad?: string;
  contexto?: string;
  tendencia?: { texto: string; clase: string };
  /** Punto junto a la etiqueta y color del ícono. Sin acento, se ve como antes de la 034. */
  acento?: Acento;
  /** Arriba a la derecha, 15 px, teñido del mismo acento. */
  icono?: ReactNode;
  /** Cifra sin abreviar, para el tooltip. El KPI pierde precisión a propósito. */
  exacto?: string;
  className?: string;
}) {
  return (
    <article
      className={cn(
        "tarjeta-premium elevable rounded-card border bg-card p-5 shadow-[var(--shadow)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-2 text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
          {acento && (
            <span
              aria-hidden
              className={cn("size-2 shrink-0 rounded-full", coloresDeAcento[acento])}
            />
          )}
          {etiqueta}
        </p>
        {icono && (
          <span
            aria-hidden
            className={cn(
              "size-[15px] shrink-0",
              acento ? coloresTextoDeAcento[acento] : "text-muted-foreground",
            )}
          >
            {icono}
          </span>
        )}
      </div>

      <p className="kpi-value mt-2 text-cifra font-semibold text-primary" title={exacto}>
        <span>{valor}</span>
        {unidad && (
          <span className="ml-1 font-sans text-cuerpo text-muted-foreground">
            {unidad}
          </span>
        )}
      </p>

      {(tendencia || contexto) && (
        <p className={cn("mt-1 text-nota text-muted-foreground", tendencia?.clase)}>
          {tendencia?.texto ?? contexto}
        </p>
      )}
    </article>
  );
}
