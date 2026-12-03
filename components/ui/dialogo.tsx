"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Un diálogo modal accesible sobre `<dialog>` nativo — task 022 B.5, el
 * primero de este proyecto.
 *
 * Sin dependencia nueva: `<dialog>` ya trae el foco atrapado, el cierre con
 * `Esc` (dispara `onCancel`), el `backdrop` y `aria-modal` gratis — es
 * exactamente lo que traería una librería de modales, sin instalar una.
 * `showModal()`/`close()` se llaman desde un efecto porque son métodos
 * imperativos del elemento, no props: React no tiene un atributo `open` que
 * abra un `<dialog>` como modal (el atributo `open` a secas lo abre **no
 * modal**, sin backdrop ni atrapa-foco).
 */
export function Dialogo({
  abierto,
  onCerrar,
  titulo,
  children,
  className,
  tamano = "chico",
  cerrarConFondo = false,
}: {
  abierto: boolean;
  onCerrar: () => void;
  titulo: string;
  children: ReactNode;
  className?: string;
  /**
   * `"grande"` (task 043, gráficas ampliadas): casi toda la pantalla, con
   * scroll propio. Es una prop y no un `className` porque `cn()` no resuelve
   * utilidades en conflicto — un segundo `w-[…]` no ganaría de forma fiable.
   */
  tamano?: "chico" | "grande";
  /** Cerrar con un clic en el fondo (fuera de la caja). Opt-in: los diálogos de carga no lo quieren. */
  cerrarConFondo?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // 🚨 Code review de B.3-B.5 (hallazgo MEDIUM): `showModal()` no deriva un
  // nombre accesible del contenido interno por sí solo. Sin `aria-labelledby`
  // apuntando al título, un lector de pantalla anuncia "diálogo" sin más
  // contexto hasta que el usuario navegue hacia adentro. `useId()` da un id
  // estable por instancia sin que cada diálogo tenga que inventarse el suyo.
  const idTitulo = useId();

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (abierto && !dialogo.open) dialogo.showModal();
    if (!abierto && dialogo.open) dialogo.close();
  }, [abierto]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={idTitulo}
      // Dispara tanto al cerrar con Esc (`cancel`) como al cerrarse por
      // cualquier otro camino (`close`, que sigue siempre a `cancel`). Un
      // solo manejador evita que `onCerrar` se llame dos veces por la misma
      // interacción.
      onCancel={onCerrar}
      onClose={onCerrar}
      // Un clic en el `::backdrop` llega con el `<dialog>` mismo como
      // `target`; se confirma con la geometría de la caja para no cerrar por
      // un clic en su propio relleno.
      onClick={
        cerrarConFondo
          ? (evento) => {
              if (evento.target !== evento.currentTarget) return;
              const caja = evento.currentTarget.getBoundingClientRect();
              const dentro =
                evento.clientX >= caja.left &&
                evento.clientX <= caja.right &&
                evento.clientY >= caja.top &&
                evento.clientY <= caja.bottom;
              if (!dentro) onCerrar();
            }
          : undefined
      }
      className={cn(
        tamano === "grande"
          ? "w-[min(1200px,95vw)] max-w-[95vw] max-h-[90vh] overflow-y-auto max-sm:w-[calc(100vw-1rem)] max-sm:max-w-[calc(100vw-1rem)] max-sm:max-h-[calc(100dvh-1rem)]"
          : "w-[min(28rem,calc(100vw-2rem))]",
        // `m-auto`: el reset de Tailwind pone margin 0 a todo y el <dialog> pierde
        // el centrado del navegador (salía pegado arriba a la izquierda).
        "m-auto rounded-card border bg-card p-0 text-foreground shadow-[var(--shadow)] backdrop:bg-foreground/40",
        className,
      )}
    >
      <div
        className={cn(
          "flex items-center justify-between gap-4 border-b p-4",
          // En el grande el contenido hace scroll: la × no se va con él.
          tamano === "grande" && "sticky top-0 z-10 bg-card",
        )}
      >
        <h2 id={idTitulo} className="text-titulo font-semibold">
          {titulo}
        </h2>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar"
          className="shrink-0 rounded-[6px] px-2 py-1 text-cuerpo text-muted-foreground hover:bg-elevated hover:text-foreground"
        >
          ×
        </button>
      </div>
      <div className="p-4">{children}</div>
    </dialog>
  );
}
