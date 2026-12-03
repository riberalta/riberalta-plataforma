import { cn } from "@/lib/cn";

export function BarraAvance({
  porcentaje,
  sobregiro = false,
  className,
}: {
  porcentaje: number;
  /** Pinta el relleno en destructivo: lo ejercido rebasó lo presupuestado. */
  sobregiro?: boolean;
  className?: string;
}) {
  const acotado = Math.min(100, Math.max(0, porcentaje));

  return (
    <span
      className={cn(
        "inline-block h-[5px] w-[92px] overflow-hidden rounded-[3px] bg-muted-foreground/22",
        className,
      )}
      role="progressbar"
      aria-valuenow={acotado}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span
        className={cn(
          "block h-full rounded-[3px]",
          sobregiro ? "bg-destructive" : "bg-primary",
        )}
        style={{ width: `${acotado}%` }}
      />
    </span>
  );
}
