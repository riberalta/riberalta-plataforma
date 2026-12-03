"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ArchivoDelExpediente } from "@/lib/queries/expediente";
import { VisorImagenes, type ImagenDelVisor } from "@/components/inventario/visor-imagenes";

/**
 * Las miniaturas de renders y fotos del expediente — task 042.
 *
 * ---------------------------------------------------------------------------
 * Por qué ahora sí `<img>` (el 017 lo evitó a propósito)
 * ---------------------------------------------------------------------------
 * El 017 dejó enlaces porque la URL firmada dura un minuto: incrustarla obligaba
 * a firmar una por imagen **en cada render** del servidor, y una página abierta
 * más de un minuto se quedaba con imágenes rotas. Este diseño no incrusta
 * ninguna URL firmada:
 *
 * - El `src` es **nuestra** ruta (`…/archivo/<id>?ver=1`), estable y sin firma.
 *   La página no firma nada al pintarse; cada imagen pasa por la misma puerta
 *   —sesión, ids, Alcance, 404 uniforme— que la descarga.
 * - La firma se pide solo cuando el navegador de verdad trae la imagen
 *   (`loading="lazy"`: una galería larga no firma lo que nadie ve), y vive diez
 *   minutos solo en ese modo.
 * - El redirect sale con `Cache-Control: private` de menos vida que la firma,
 *   así que volver a pintar la galería no vuelve a firmar ni apunta nunca a una
 *   firma caducada.
 * - La ruta solo sirve en línea si el archivo es imagen (categoría de galería
 *   y extensión jpg/png/webp). Un `?ver=1` sobre un PDF recibe la descarga.
 *
 * `<img>` y no `next/image`: el optimizador tendría que ir a buscar la URL
 * firmada de Supabase (patrones remotos, y un caché del servidor que guardaría
 * imágenes privadas fuera del Alcance). No vale la pena para una miniatura.
 *
 * ---------------------------------------------------------------------------
 * Task 046: la miniatura amplía en el lugar
 * ---------------------------------------------------------------------------
 * Antes era un `<a target="_blank">`; ahora es un `<button>` que abre
 * `VisorImagenes` (un `Dialogo` grande, como las gráficas del 043) con
 * anterior/siguiente dentro de ESTA galería — `bloque-expediente.tsx` monta
 * una por sección, así que renders y planos navegan por separado. El original
 * en otra pestaña sigue a un clic, como liga secundaria dentro del visor.
 * Componente de cliente: su único llamador (`bloque-expediente.tsx`) ya lo es,
 * y `acciones` es una función, que no podría cruzar desde un servidor.
 */
export function GaleriaRenders({
  proyectoId,
  unidadVentaId,
  archivos,
  acciones,
}: {
  proyectoId: string;
  unidadVentaId: string;
  archivos: ArchivoDelExpediente[];
  /** Lo que va al pie de cada miniatura, p. ej. "Quitar". Opcional por permisos. */
  acciones?: (archivo: ArchivoDelExpediente) => ReactNode;
}) {
  // Memo: el visor precarga las vecinas en un efecto que depende de esta lista.
  const imagenes = useMemo<ImagenDelVisor[]>(
    () =>
      archivos.map((archivo) => ({
        id: archivo.id,
        nombre: archivo.nombre_archivo,
        // Task 049: la URL firmada por la página; la ruta protegida queda de respaldo.
        ruta: archivo.url_firmada ?? `/proyectos/${proyectoId}/inventario/${unidadVentaId}/archivo/${archivo.id}?ver=1`,
      })),
    [archivos, proyectoId, unidadVentaId],
  );

  const [indice, setIndice] = useState<number | null>(null);
  // La miniatura que abrió el visor: ahí regresa el foco al cerrar, aunque se
  // haya navegado a otra imagen (mismo criterio que el botón "Ampliar" del 043).
  const refOrigen = useRef<HTMLButtonElement | null>(null);
  const estuvoAbierto = useRef(false);

  // Si "Quitar" deja la galería más corta con el visor abierto, el índice se
  // acota (o se cierra si ya no hay imágenes) en vez de apuntar a nada.
  const total = imagenes.length;
  const indiceVigente = indice === null || total === 0 ? null : Math.min(indice, total - 1);

  // El efecto de `Dialogo` (hijo) corre antes que este: `close()` ya pasó.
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

  return (
    <>
      <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {imagenes.map((imagen, i) => {
          const archivo = archivos[i];
          return (
            <li
              key={archivo.id}
              className="overflow-hidden rounded-card border bg-card shadow-[var(--shadow)]"
            >
              {/* El nombre accesible del botón es el `alt` de la imagen: el nombre del archivo. */}
              <button
                type="button"
                onClick={(evento) => {
                  refOrigen.current = evento.currentTarget;
                  setIndice(i);
                }}
                aria-haspopup="dialog"
                title={`Ver ${imagen.nombre}`}
                className="block aspect-[4/3] w-full cursor-zoom-in bg-elevated"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- ver el comentario del encabezado: next/image no aplica a URLs firmadas privadas */}
                <img
                  src={imagen.ruta}
                  alt={imagen.nombre}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition-opacity hover:opacity-90"
                />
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
      <VisorImagenes
        imagenes={imagenes}
        indice={indiceVigente}
        onCambiar={setIndice}
        onCerrar={() => setIndice(null)}
      />
    </>
  );
}
