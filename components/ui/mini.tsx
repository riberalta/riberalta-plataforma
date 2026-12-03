import { cn } from "@/lib/cn";
import type { Acento } from "./tarjeta-kpi";

/**
 * Un `TarjetaKpi` sin tarjeta: etiqueta micro + valor, para meter varios
 * dentro de un panel (minis de Águilas — task 033 §3). No dibuja borde ni
 * fondo propio; el panel que lo contiene decide el layout.
 */
export function Mini({
  etiqueta,
  valor,
  acento,
  exacto,
  className,
}: {
  etiqueta: string;
  /** Ya formateado. */
  valor: string;
  acento?: Acento;
  /** Cifra sin abreviar, para el tooltip. */
  exacto?: string;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
        {etiqueta}
      </p>
      <p
        className={cn(
          "kpi-value text-titulo font-semibold",
          acento ? coloresTextoDeAcento[acento] : "text-foreground",
        )}
        title={exacto}
      >
        {valor}
      </p>
    </div>
  );
}

// Duplicado deliberado del mapa de `tarjeta-kpi.tsx`: son dos componentes de
// presentación sin estado compartido, y una tercera fuente de verdad para
// "qué color es cada acento" (un módulo aparte que los dos importaran) sería
// una abstracción para dos usos, justo lo que YAGNI pide no hacer todavía.
// Si aparece un tercer consumidor, se extrae entonces.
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
} as const satisfies Record<Acento, string>;
