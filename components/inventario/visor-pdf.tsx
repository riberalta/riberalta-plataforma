"use client";

import { useEffect } from "react";
import { Dialogo } from "@/components/ui/dialogo";

/**
 * El visor de PDF del expediente — task 059.
 *
 * Pedido de Alex: "visualizar el PDF, que no necesariamente se tenga que
 * bajar", y "como lo hacemos con las fotos de renders". Es el hermano de
 * `VisorImagenes` (task 046): mismo `Dialogo` grande con cierre por fondo,
 * anterior/siguiente (botones y ←/→), contador y liga al original. Lo que
 * cambia es el cuerpo: un `<iframe>` con el PDF, que el navegador pinta con su
 * visor nativo (zoom, buscar, paginar) — sin `pdf.js` ni bundle extra.
 *
 * El `src` es la URL firmada por la página (task 049) o la ruta protegida con
 * `?ver=1` de respaldo: este componente no arma URLs, las recibe ya hechas.
 *
 * iOS no pinta PDF dentro de un `<iframe>` de forma confiable, así que la
 * galería (`galeria-pdf.tsx`) abre en pestaña nueva en pantallas angostas en
 * vez de montar este diálogo.
 */

export type PdfDelVisor = {
  id: string;
  nombre: string;
  /** Para ver en línea: URL firmada o `…/archivo/<id>?ver=1`. */
  ruta: string;
  /** Para descargar: la ruta protegida sin `?ver=1`. */
  rutaDescarga: string;
};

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

const CLASE_BOTON =
  "inline-flex items-center rounded-[6px] border bg-card px-2 py-1 text-micro text-foreground hover:bg-elevated";

export function VisorPdf({
  documentos,
  indice,
  onCambiar,
  onCerrar,
}: {
  documentos: PdfDelVisor[];
  /** `null` = cerrado. */
  indice: number | null;
  onCambiar: (indice: number) => void;
  onCerrar: () => void;
}) {
  const total = documentos.length;
  const actual = indice === null ? undefined : documentos[indice];
  const hayVarios = total > 1;

  function mover(paso: 1 | -1) {
    if (indice === null || !hayVarios) return;
    onCambiar((indice + paso + total) % total);
  }

  useFlechas(actual !== undefined && hayVarios, mover);

  return (
    <Dialogo
      abierto={actual !== undefined}
      onCerrar={onCerrar}
      titulo={actual?.nombre ?? ""}
      tamano="grande"
      cerrarConFondo
      className="backdrop:bg-black/80!"
    >
      {actual ? (
        <div className="flex flex-col gap-3">
          {/*
            `key`: cada PDF es un iframe nuevo; así no se ve el anterior
            mientras carga el siguiente. La altura deja sitio a la barra.
          */}
          <iframe
            key={actual.id}
            src={actual.ruta}
            title={actual.nombre}
            className="block h-[calc(90vh-10rem)] w-full rounded-[6px] border bg-elevated max-sm:h-[calc(100dvh-11rem)]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-micro text-muted-foreground">
            <div className="flex items-center gap-2">
              {hayVarios && (
                <>
                  <button
                    type="button"
                    onClick={() => mover(-1)}
                    title="Anterior (←)"
                    className={CLASE_BOTON}
                  >
                    ← Anterior
                  </button>
                  <button
                    type="button"
                    onClick={() => mover(1)}
                    title="Siguiente (→)"
                    className={CLASE_BOTON}
                  >
                    Siguiente →
                  </button>
                </>
              )}
              <span className="num" aria-live="polite">
                {(indice ?? 0) + 1} / {total}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <a
                href={actual.ruta}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-foreground"
              >
                Abrir en pestaña nueva ↗
              </a>
              <a
                href={actual.rutaDescarga}
                className="underline underline-offset-2 hover:text-foreground"
              >
                Descargar
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </Dialogo>
  );
}
