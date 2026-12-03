"use client";

import { useState } from "react";
import { Boton } from "@/components/ui/boton";

/**
 * Recorrido virtual 360° del proyecto (task 041, migración 040).
 *
 * El tour lo hospeda el proveedor del cliente (Hauslab/3DVista) y pesa varios
 * megas de panorámicas: **no se carga hasta que alguien lo pide.** Antes del
 * clic solo existe esta tarjeta; el `<iframe>` nace al presionar el botón, así
 * que el resumen pesa lo mismo con o sin tour.
 *
 * La liga ya viene filtrada por el `check` de la 040 (`^https://`). Se vuelve a
 * comprobar aquí porque este es el punto donde llega a un `src`, y un `iframe`
 * con `javascript:` sería un XSS en el dominio de la plataforma.
 */
export function RecorridoVirtual({
  url,
  nombreProyecto,
}: {
  url: string;
  nombreProyecto: string;
}) {
  const [abierto, setAbierto] = useState(false);

  if (!url.startsWith("https://")) return null;

  return (
    <section
      aria-labelledby="recorrido-virtual-titulo"
      className="overflow-hidden rounded-card border bg-card shadow-[var(--shadow)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          <h2 id="recorrido-virtual-titulo" className="text-dato font-semibold">
            Recorrido virtual 360°
          </h2>
          <p className="text-nota text-muted-foreground">{nombreProyecto}</p>
        </div>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-nota font-medium text-primary underline-offset-4 hover:underline"
        >
          Abrir en pantalla completa ↗
        </a>
      </div>

      {abierto ? (
        <div className="relative aspect-video w-full bg-muted">
          <iframe
            src={url}
            title={`Recorrido virtual de ${nombreProyecto}`}
            className="absolute inset-0 h-full w-full border-0"
            allow="fullscreen; accelerometer; gyroscope; xr-spatial-tracking"
            referrerPolicy="no-referrer"
            // Sin `allow-top-navigation`: el tour no puede sacar al usuario
            // de la plataforma. `allow-same-origin` es del origen del
            // proveedor (no del nuestro) y 3DVista lo necesita para cargar.
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-pointer-lock allow-forms allow-modals allow-downloads"
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-4 bg-primary/5 px-4 py-5">
          <span aria-hidden className="font-display text-cifra text-primary">
            360°
          </span>
          <p className="min-w-48 flex-1 text-nota text-muted-foreground">
            Recorre fachada, amenidades e interiores como si estuvieras ahí. Se carga
            solo cuando lo abres.
          </p>
          <Boton onClick={() => setAbierto(true)}>Iniciar recorrido</Boton>
        </div>
      )}
    </section>
  );
}
