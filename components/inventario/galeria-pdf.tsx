"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { VisorPdf, type PdfDelVisor } from "@/components/inventario/visor-pdf";
import { abrirEnPestanaNueva, prefierePestanaNueva } from "@/lib/cliente/abrir-pdf";
import type { ArchivoDelExpediente } from "@/lib/queries/expediente";

/**
 * Los PDF del expediente como tarjetas, con visor — task 059.
 *
 * Hermana de `GaleriaRenders` (task 042/046/049): mismo grid, misma tarjeta
 * (clic abre el visor, `acciones` al pie para "Quitar"), mismo manejo del
 * índice si "Quitar" acorta la lista con el visor abierto, mismo regreso del
 * foco a la tarjeta que lo abrió. Lo que cambia es que en vez de miniatura
 * hay un ícono: un PDF no tiene vista previa sin renderizarlo, y renderizarlo
 * sería justamente el bundle que este task evita.
 *
 * En iOS (cualquier orientación) y en pantallas angostas el clic abre el PDF
 * en pestaña nueva: iOS no pinta PDF dentro de un `<iframe>` de forma
 * confiable, y "verlo sin bajarlo" se cumple igual con la pestaña.
 *
 * La URL del iframe es SIEMPRE la ruta protegida `?ver=1`, no la firma en lote
 * de la página: un contrato trae datos del comprador y no debe quedar una hora
 * firmado dentro del HTML (code review del 059).
 */

function IconoPdf() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="size-10"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6M9 17h6" />
    </svg>
  );
}

function tamano(bytes: number | null): string {
  if (bytes === null) return "—";
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function GaleriaPdf({
  proyectoId,
  unidadVentaId,
  archivos,
  acciones,
}: {
  proyectoId: string;
  unidadVentaId: string;
  archivos: ArchivoDelExpediente[];
  /** Lo que va al pie de cada tarjeta, p. ej. "Quitar". Opcional por permisos. */
  acciones?: (archivo: ArchivoDelExpediente) => ReactNode;
}) {
  const documentos = useMemo<PdfDelVisor[]>(
    () =>
      archivos.map((archivo) => {
        const rutaDescarga = `/proyectos/${proyectoId}/inventario/${unidadVentaId}/archivo/${archivo.id}`;
        return {
          id: archivo.id,
          nombre: archivo.nombre_archivo,
          // Siempre la ruta protegida (sesión + alcance, firma de 600 s): los
          // PDF no se firman en lote como las imágenes — code review del 059.
          ruta: `${rutaDescarga}?ver=1`,
          rutaDescarga,
        };
      }),
    [archivos, proyectoId, unidadVentaId],
  );

  const [indice, setIndice] = useState<number | null>(null);
  const refOrigen = useRef<HTMLButtonElement | null>(null);
  const estuvoAbierto = useRef(false);

  const total = documentos.length;
  const indiceVigente = indice === null || total === 0 ? null : Math.min(indice, total - 1);

  useEffect(() => {
    if (indiceVigente !== null) {
      estuvoAbierto.current = true;
      return;
    }
    if (estuvoAbierto.current) {
      estuvoAbierto.current = false;
      if (refOrigen.current?.isConnected) refOrigen.current.focus();
    }
  }, [indiceVigente]);

  function abrir(i: number, boton: HTMLButtonElement) {
    if (prefierePestanaNueva()) {
      abrirEnPestanaNueva(documentos[i].ruta);
      return;
    }
    refOrigen.current = boton;
    setIndice(i);
  }

  return (
    <>
      <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {documentos.map((documento, i) => {
          const archivo = archivos[i];
          return (
            <li
              key={archivo.id}
              className="overflow-hidden rounded-card border bg-card shadow-[var(--shadow)]"
            >
              <button
                type="button"
                onClick={(evento) => abrir(i, evento.currentTarget)}
                aria-label={`Ver ${documento.nombre}`}
                title={`Ver ${documento.nombre}`}
                className="flex aspect-[4/3] w-full cursor-pointer flex-col items-center justify-center gap-2 bg-elevated text-muted-foreground transition-colors hover:text-primary"
              >
                <IconoPdf />
                <span className="text-micro uppercase tracking-[.08em]">PDF · {tamano(archivo.bytes)}</span>
              </button>
              <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                <span
                  className="truncate text-micro text-muted-foreground"
                  title={archivo.nombre_archivo}
                >
                  {archivo.nombre_archivo}
                </span>
                {acciones && <span className="shrink-0">{acciones(archivo)}</span>}
              </div>
            </li>
          );
        })}
      </ul>
      <VisorPdf
        documentos={documentos}
        indice={indiceVigente}
        onCambiar={setIndice}
        onCerrar={() => setIndice(null)}
      />
    </>
  );
}
