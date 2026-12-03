"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "@/components/chrome/menu";
import type { GrupoNavegacion } from "@/lib/navegacion";

/**
 * El menú bajo 1024 px.
 *
 * Vive dentro del encabezado, no flotando sobre él: la versión anterior era un
 * `<details>` con `position: fixed` y `z-40` que tapaba el nombre del proyecto,
 * porque el encabezado es `sticky` con `z-20`.
 *
 * Es componente de cliente por una sola razón: cerrarse al navegar. Un
 * `<details>` no se entera de que cambió la ruta y se queda abierto encima del
 * contenido.
 */
export function MenuMovil({
  grupos,
  gruposPorProyecto,
}: {
  grupos: GrupoNavegacion[];
  gruposPorProyecto?: Record<string, GrupoNavegacion[]>;
}) {
  const ruta = usePathname();

  // Se guarda la ruta en la que se abrió, no un booleano. Así, cuando la ruta
  // cambia —por un enlace o por el botón atrás del navegador— el menú queda
  // cerrado sin necesidad de un efecto que sincronice estado.
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null);
  const abierto = abiertoEn === ruta;

  if (grupos.length === 0) return null;

  return (
    <div className="relative lg:hidden">
      <button
        type="button"
        onClick={() => setAbiertoEn(abierto ? null : ruta)}
        aria-expanded={abierto}
        aria-controls="menu-movil"
        className="rounded-[6px] border border-primary/35 bg-primary/10 px-3 py-2 text-dato font-medium text-primary"
      >
        Menú
      </button>

      {abierto && (
        <>
          {/* Cierra al tocar fuera. */}
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setAbiertoEn(null)}
            className="fixed inset-0 z-30 cursor-default"
          />
          <div
            id="menu-movil"
            className="absolute left-0 top-full z-40 mt-2 max-h-[70vh] w-60 overflow-y-auto rounded-card border bg-card shadow-[var(--shadow)]"
          >
            <Menu grupos={grupos} gruposPorProyecto={gruposPorProyecto} onNavegar={() => setAbiertoEn(null)} />
          </div>
        </>
      )}
    </div>
  );
}
