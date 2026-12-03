import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * "Cada vez que aparezca una unidad o un cliente, que sea hipervínculo al
 * detalle de esa unidad" — task 043. No hay página de cliente: el nombre de un
 * comprador lleva a la unidad que compró, a la misma ruta.
 *
 * Una sola función arma la URL para que ninguna pantalla la escriba a mano y
 * se desvíe de `app/(protegido)/proyectos/[proyectoId]/inventario/[unidadVentaId]`.
 */
export function rutaDeUnidad(proyectoId: string, unidadVentaId: string): string {
  return `/proyectos/${proyectoId}/inventario/${unidadVentaId}`;
}

/**
 * Enlace discreto: conserva el color y el peso del texto que envuelve y solo
 * se delata al pasar el mouse (subrayado y color primario). El anillo de foco
 * visible lo pone `app/globals.css` para todo `a:focus-visible`.
 *
 * Server component — `<Link>` funciona igual en los dos lados.
 */
export function EnlaceUnidad({
  proyectoId,
  unidadVentaId,
  children,
  className,
  ariaLabel,
  fueraDelTabulador = false,
}: {
  proyectoId: string;
  unidadVentaId: string;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
  /** Segundo enlace al mismo destino en la misma fila: clic sí, otra parada de Tab no. */
  fueraDelTabulador?: boolean;
}) {
  return (
    <Link
      href={rutaDeUnidad(proyectoId, unidadVentaId)}
      aria-label={ariaLabel}
      tabIndex={fueraDelTabulador ? -1 : undefined}
      className={cn(
        "rounded-[2px] underline-offset-4 transition-colors hover:text-primary hover:underline",
        className,
      )}
    >
      {children}
    </Link>
  );
}
