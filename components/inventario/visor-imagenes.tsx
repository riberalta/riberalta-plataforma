"use client";

import { useEffect } from "react";
import { Dialogo } from "@/components/ui/dialogo";

/**
 * El visor de imágenes del expediente — task 046.
 *
 * Pedido del cliente: al hacer clic en una miniatura (renders, planos en
 * imagen), que la imagen "se haga grande y luego regrese", como las gráficas
 * ampliables (task 043), en vez de abrirse en otra pestaña. Es el mismo
 * `Dialogo` grande con cierre por fondo; aquí solo se agrega lo propio de una
 * galería: anterior/siguiente (botones y ←/→), el contador y una liga
 * secundaria al original.
 *
 * El `src` es la MISMA ruta protegida de la miniatura (`…/archivo/<id>?ver=1`,
 * ver el encabezado de `galeria-renders.tsx`): este componente no arma URLs,
 * las recibe ya hechas.
 */

export type ImagenDelVisor = {
  id: string;
  nombre: string;
  /** La ruta protegida con `?ver=1`, tal como la arma la galería. */
  ruta: string;
};

/** Precarga las vecinas para que anterior/siguiente no espere a la red. */
function usePrecargarVecinas(imagenes: ImagenDelVisor[], indice: number | null) {
  useEffect(() => {
    if (indice === null || imagenes.length < 2) return;
    const total = imagenes.length;
    const vecinas = new Set([(indice + 1) % total, (indice - 1 + total) % total]);
    vecinas.delete(indice);
    vecinas.forEach((i) => {
      const imagen = new window.Image();
      imagen.decoding = "async";
      imagen.src = imagenes[i].ruta;
    });
  }, [imagenes, indice]);
}

/** ←/→ mientras el visor está abierto. Esc ya lo resuelve el `<dialog>`. */
function useFlechas(activo: boolean, mover: (paso: 1 | -1) => void) {
  useEffect(() => {
    if (!activo) return;
    function alTeclear(evento: KeyboardEvent) {
      if (evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
      if (evento.key === "ArrowRight") {
        evento.preventDefault();
        mover(1);
      } else if (evento.key === "ArrowLeft") {
        evento.preventDefault();
        mover(-1);
      }
    }
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [activo, mover]);
}

function Flecha({ direccion }: { direccion: "izquierda" | "derecha" }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="size-5"
    >
      <path d={direccion === "izquierda" ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
    </svg>
  );
}

const CLASE_BOTON_NAV =
  "absolute top-1/2 z-10 -translate-y-1/2 inline-flex size-10 items-center justify-center rounded-full border bg-card/85 text-foreground shadow-[var(--shadow)] backdrop-blur-sm hover:bg-elevated";

export function VisorImagenes({
  imagenes,
  indice,
  onCambiar,
  onCerrar,
}: {
  imagenes: ImagenDelVisor[];
  /** `null` = cerrado. */
  indice: number | null;
  onCambiar: (indice: number) => void;
  onCerrar: () => void;
}) {
  const total = imagenes.length;
  const actual = indice === null ? undefined : imagenes[indice];
  const hayVarias = total > 1;

  function mover(paso: 1 | -1) {
    if (indice === null || !hayVarias) return;
    onCambiar((indice + paso + total) % total);
  }

  useFlechas(actual !== undefined && hayVarias, mover);
  usePrecargarVecinas(imagenes, indice);

  return (
    <Dialogo
      abierto={actual !== undefined}
      onCerrar={onCerrar}
      titulo={actual?.nombre ?? ""}
      tamano="grande"
      cerrarConFondo
      // Fondo oscuro en los dos temas (en oscuro, `foreground/40` es claro).
      // `!` porque `cn()` no resuelve el conflicto con el backdrop del Dialogo.
      className="backdrop:bg-black/80!"
    >
      {actual ? (
        <div className="flex flex-col gap-3">
          <div className="relative flex items-center justify-center">
            {/*
              `key`: cada imagen es un elemento nuevo, así no se ve la anterior
              mientras carga la siguiente y la entrada (`starting:`) se repite.
            */}
            {/* eslint-disable-next-line @next/next/no-img-element -- ver el encabezado de galeria-renders.tsx: next/image no aplica a URLs firmadas privadas */}
            <img
              key={actual.id}
              src={actual.ruta}
              alt={actual.nombre}
              loading="eager"
              decoding="async"
              className="block h-auto max-h-[calc(90vh-9rem)] w-auto max-w-full rounded-[6px] bg-elevated object-contain max-sm:max-h-[calc(100dvh-10rem)] motion-safe:transition-[opacity,scale] motion-safe:duration-200 motion-safe:ease-out motion-safe:starting:scale-[.97] motion-safe:starting:opacity-0"
            />
            {hayVarias && (
              <>
                <button
                  type="button"
                  onClick={() => mover(-1)}
                  aria-label="Imagen anterior"
                  title="Anterior (←)"
                  className={`${CLASE_BOTON_NAV} left-1`}
                >
                  <Flecha direccion="izquierda" />
                </button>
                <button
                  type="button"
                  onClick={() => mover(1)}
                  aria-label="Imagen siguiente"
                  title="Siguiente (→)"
                  className={`${CLASE_BOTON_NAV} right-1`}
                >
                  <Flecha direccion="derecha" />
                </button>
              </>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 text-micro text-muted-foreground">
            <span className="num" aria-live="polite">
              {(indice ?? 0) + 1} / {total}
            </span>
            <a
              href={actual.ruta}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Abrir original ↗
            </a>
          </div>
        </div>
      ) : null}
    </Dialogo>
  );
}
