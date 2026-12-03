import type {
  HTMLAttributes,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";

/**
 * Tabla densa. La fila mide 36 px para que veinte renglones quepan sin scroll
 * vertical en una laptop, que es la densidad que el prep promete.
 *
 * El contenedor hace scroll horizontal en vez de comprimir columnas: una cifra
 * financiera partida en dos líneas es peor que desplazarse.
 */
export function Tabla({ className, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto rounded-card border bg-card shadow-[var(--shadow)]">
      <table
        className={cn("w-full min-w-[720px] border-collapse", className)}
        {...props}
      />
    </div>
  );
}

export function EncabezadoTabla(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className="sticky top-0 z-10 bg-card" {...props} />;
}

export function CuerpoTabla(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className="divide-y divide-border/60" {...props} />;
}

/**
 * El pie de los totales (task 056). Doble filete dorado arriba y un velo cálido
 * del mismo tono: se distingue de los renglones sin gritar, como el pie de un
 * estado de cuenta impreso. Las cifras van en semibold; la etiqueta, con
 * `TdTotal`.
 */
export function PieTabla({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tfoot
      className={cn(
        "border-t-4 border-double border-primary/70 bg-primary/[0.11] font-semibold",
        className,
      )}
      {...props}
    />
  );
}

/**
 * La celda que nombra un total o subtotal: versalitas doradas, el mismo
 * lenguaje que los encabezados de columna (`Th`), para que el ojo lea "esto
 * resume" antes de leer la cifra.
 */
export function TdTotal({
  className,
  subtotal = false,
  ...props
}: TdHTMLAttributes<HTMLTableCellElement> & {
  /** Un subtotal se nombra en tono apagado; el total, en dorado. */
  subtotal?: boolean;
}) {
  return (
    <td
      className={cn(
        "h-9 px-3 py-2 text-micro font-semibold uppercase tracking-[.08em]",
        // Prop y no clase: `cn` no resuelve utilidades en conflicto.
        subtotal ? "text-muted-foreground" : "text-primary",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Un subtotal dentro del cuerpo (p. ej. por año en Cobranza): velo más tenue
 * que el del pie y un filete fino dorado **debajo**, que cierra el grupo. Va
 * abajo y no arriba porque `divide-y` (Tailwind v4) ya pinta el borde inferior
 * de cada renglón: así el color es determinista. Jerarquía: renglón → subtotal
 * → total.
 */
export const CLASE_SUBTOTAL =
  "border-b border-primary/45 bg-primary/[0.055] font-medium";

/** Encabezado de columna: dorado, porque aquí el dorado es jerarquía. */
export function Th({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cn(
        "h-9 px-3 text-left text-micro font-semibold uppercase tracking-[.08em] text-primary",
        className,
      )}
      {...props}
    />
  );
}

export function Td({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("h-9 px-3 py-2 text-dato", className)} {...props} />;
}
