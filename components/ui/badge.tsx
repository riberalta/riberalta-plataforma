import { cn } from "@/lib/cn";

const estilos = {
  vendida: "border-success/30 bg-success/12 text-success",
  apartada: "border-warning/30 bg-warning/12 text-warning",
  disponible: "border-border bg-muted-foreground/10 text-muted-foreground",
  aportada: "border-info/30 bg-info/12 text-info",
  revision: "border-info/30 bg-info/12 text-info",
  vencida: "border-destructive/35 bg-destructive/14 text-destructive",
  solido: "border-transparent bg-destructive text-primary-foreground",
  por_vencer: "border-warning/30 bg-warning/12 text-warning",
  vigente: "border-success/30 bg-success/12 text-success",
} as const;

export type VarianteBadge = keyof typeof estilos;

/**
 * Punto de color más palabra. El texto es obligatorio a propósito: un badge que
 * solo comunica por color deja fuera a quien no lo distingue.
 *
 * Ninguna variante es dorada: el dorado es jerarquía, nunca estado.
 */
export function Badge({
  texto,
  variante = "disponible",
  className,
}: {
  texto: string;
  variante?: VarianteBadge;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-nota font-medium",
        estilos[variante],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {texto}
    </span>
  );
}
