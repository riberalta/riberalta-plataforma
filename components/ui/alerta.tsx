import { cn } from "@/lib/cn";

const estilos = {
  crit: "border-l-destructive bg-destructive/6",
  warn: "border-l-warning bg-warning/6",
  ok: "border-l-success bg-success/5",
  neutro: "border-l-muted-foreground bg-card",
} as const;

export type VarianteAlerta = keyof typeof estilos;

export function Alerta({
  titulo,
  texto,
  valor,
  unidad,
  variante = "neutro",
  className,
}: {
  titulo: string;
  texto: React.ReactNode;
  /** Cifra grande a la derecha: días restantes, monto pendiente. */
  valor?: string;
  unidad?: string;
  variante?: VarianteAlerta;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 rounded-card border border-l-[3px] p-4",
        estilos[variante],
        className,
      )}
    >
      <div>
        <p className="text-cuerpo font-semibold">{titulo}</p>
        <div className="mt-1 text-nota text-muted-foreground">{texto}</div>
      </div>

      {valor && (
        <div className="text-right">
          <p className="stat text-seccion font-semibold">{valor}</p>
          {unidad && (
            <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
              {unidad}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
