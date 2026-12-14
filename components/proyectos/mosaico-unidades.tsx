import Link from "next/link";
import { Mini } from "@/components/ui/mini";
import { rutaDeUnidad } from "@/components/ui/enlace-unidad";
import { cn } from "@/lib/cn";
import { etiquetaEstatus } from "@/lib/etiquetas";
import { formatoEntero, formatoMoneda } from "@/lib/formato";
import type {
  EstatusVenta,
  InventarioProyecto,
  UnidadDeVenta,
} from "@/lib/queries/lectura";
import type { PosicionEnMosaico } from "@/lib/queries/mosaico";

/**
 * El "plano de disponibilidad" de Águilas, adaptado — task 033 §1 #10, §6
 * decisión 3. San Jerónimo es sintético y no tiene planta real, así que no
 * hay imagen de edificio con pines: es un **mosaico abstracto** de celdas,
 * una por unidad, coloreada por estatus. Un plano con imagen real y pines es
 * un task futuro (§9.5), no este.
 *
 * Task 047 (migración 043): si el proyecto tiene foto del edificio
 * (`mosaico_ruta`) y sus unidades tienen posición, el mosaico se pinta **sobre
 * la foto**: una etiqueta por unidad en su lugar real, coloreada por estatus
 * y enlazada a su ficha. Sin foto, la cuadrícula de siempre.
 *
 * Componente puro de presentación: cada unidad ya trae su `estatus` y su
 * `precio_lista` calculados por `lectura.v_unidades`; aquí solo se clasifica
 * (regla 2 de CLAUDE.md admite comparar/clasificar, nunca sumar).
 */

type ClaseDeCelda = "vendida" | "apartada" | "disponible" | "aportada";

/**
 * Los seis valores de `EstatusVenta` en las tres cubetas visuales del
 * mosaico. Mismo criterio que `lib/etiquetas.ts::varianteEstatus()`:
 * vendida/escriturada/finiquitada comparten cubeta porque `v_inventario` ya
 * las agrupa en `vendidas` (pintarlas distinto contradiría los minis de
 * abajo, que usan esa misma columna). `cancelada` se trata como
 * `disponible` — "un renglón sin venta, no una alerta" — mismo texto que ya
 * usa `lib/etiquetas.ts` para el badge de inventario.
 */
const CLASE_DE_ESTATUS: Record<EstatusVenta, ClaseDeCelda> = {
  disponible: "disponible",
  apartada: "apartada",
  vendida: "vendida",
  escriturada: "vendida",
  finiquitada: "vendida",
  cancelada: "disponible",
  // 050: la permuta tiene su propia cubeta; nunca se pinta como disponible.
  aportada: "aportada",
};

/**
 * Colores por cubeta. Se reutiliza la misma paleta de baja opacidad que ya
 * usa `components/ui/badge.tsx` para estos tres estados (success/warning/
 * neutro) en vez de inventar un tono nuevo — mismo lenguaje visual, y ya
 * está afinada para contraste AA en los dos temas (riesgo anotado en §10
 * del task: "verificar contraste en tema claro").
 */
const ESTILO_DE_CELDA: Record<ClaseDeCelda, string> = {
  vendida: "border-success/30 bg-success/25 text-success",
  apartada: "border-warning/30 bg-warning/25 text-warning",
  disponible: "border-border bg-muted text-muted-foreground",
  aportada: "border-info/30 bg-info/25 text-info",
};

const ETIQUETA_LEYENDA: Record<ClaseDeCelda, string> = {
  vendida: "Vendida",
  apartada: "Apartada",
  disponible: "Disponible",
  aportada: "Aportada (permuta)",
};

const ORDEN_LEYENDA: ClaseDeCelda[] = ["vendida", "apartada", "disponible", "aportada"];

/**
 * Etiquetas sobre la foto: sólidas, para leerse sobre cualquier fondo (árboles,
 * cielo, fachada). La misma cubeta de color que las celdas.
 */
const ESTILO_DE_PIN: Record<ClaseDeCelda, string> = {
  vendida: "border-success bg-success text-white",
  apartada: "border-warning bg-warning text-black",
  disponible: "border-foreground/40 bg-card/95 text-foreground",
  aportada: "border-info bg-info text-white",
};

function detalleDe(unidad: UnidadDeVenta): string {
  return [unidad.etiqueta, unidad.cliente ?? "sin comprador", formatoMoneda(unidad.precio_lista)].join(" · ");
}

export function MosaicoUnidades({
  unidades,
  inventario,
  proyectoId,
  mosaicoRuta = null,
  mosaicoUrl,
  posiciones = {},
}: {
  unidades: UnidadDeVenta[];
  inventario: InventarioProyecto;
  proyectoId: string;
  /** Ruta de la foto del edificio (migración 043); `null` = cuadrícula. */
  mosaicoRuta?: string | null;
  /** Task 049: URL firmada por la página; si falta, la ruta protegida. */
  mosaicoUrl?: string;
  /** Posición de cada unidad sobre la foto, por `unidad_venta_id`. */
  posiciones?: Record<string, PosicionEnMosaico>;
}) {
  const ubicadas = unidades.filter((u) => posiciones[u.unidad_venta_id]);
  const sinUbicar = unidades.filter((u) => !posiciones[u.unidad_venta_id]);
  const conFoto = mosaicoRuta !== null && ubicadas.length > 0;

  // El resumen que un lector de pantalla necesita: un mosaico de N celdas no
  // se lee celda por celda (§10 del task lo pide a propósito), así que el
  // `role="img"` del contenedor lleva las cifras ya en texto. Salen de
  // `inventario`, no de contar `unidades` en este componente — son la misma
  // fuente que ya pintan los minis de abajo, para que nunca discrepen.
  const etiquetaAria =
    `Mosaico de ${formatoEntero(inventario.unidades_venta)} unidades: ` +
    `${formatoEntero(inventario.vendidas)} vendidas, ` +
    `${formatoEntero(inventario.apartadas)} apartadas, ` +
    `${formatoEntero(inventario.disponibles)} disponibles` +
    (inventario.aportadas > 0
      ? `, ${formatoEntero(inventario.aportadas)} aportadas (permuta)`
      : "");

  return (
    <section className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <p className="text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
          Plano de disponibilidad · mosaico de unidades
        </p>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-nota text-muted-foreground">
          {ORDEN_LEYENDA.filter((clase) => clase !== "aportada" || inventario.aportadas > 0).map((clase) => (
            <li key={clase} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className={cn(
                  "size-2.5 shrink-0 border",
                  conFoto ? "rounded-full" : "rounded-[3px]",
                  conFoto ? ESTILO_DE_PIN[clase] : ESTILO_DE_CELDA[clase],
                )}
              />
              {ETIQUETA_LEYENDA[clase]}
            </li>
          ))}
        </ul>
      </div>

      {unidades.length === 0 ? (
        <p className="text-nota text-muted-foreground">
          Este proyecto todavía no tiene unidades cargadas.
        </p>
      ) : conFoto ? (
        <div className="space-y-2">
          {/* Task 049: `min-h` reserva el lugar mientras baja la foto — sin
              él, el recuadro medía cero y las etiquetas flotaban sobre nada. */}
          <div className="relative min-h-48 overflow-hidden rounded-[8px] border bg-elevated sm:min-h-80">
            {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada de Supabase detrás de /proyectos/[id]/mosaico; next/image necesitaría remotePatterns */}
            <img
              // `?v=` cambia si se reemplaza la foto: no se reutiliza un redirect viejo.
              src={mosaicoUrl ?? `/proyectos/${proyectoId}/mosaico?v=${mosaicoRuta.split("/").pop()}`}
              alt="Vista aérea del edificio con cada unidad marcada"
              className="block h-auto w-full"
              decoding="async"
            />
            <ul aria-label={etiquetaAria}>
              {ubicadas.map((unidad) => {
                const clase = CLASE_DE_ESTATUS[unidad.estatus] ?? "disponible";
                const { x, y } = posiciones[unidad.unidad_venta_id]!;
                return (
                  <li
                    key={unidad.unidad_venta_id}
                    className="absolute -translate-x-1/2 -translate-y-1/2"
                    style={{ left: `${x}%`, top: `${y}%` }}
                  >
                    <Link
                      href={rutaDeUnidad(proyectoId, unidad.unidad_venta_id)}
                      title={detalleDe(unidad)}
                      aria-label={`${unidad.etiqueta} · ${etiquetaEstatus(unidad.estatus)} · ver detalle`}
                      className={cn(
                        // En celular las etiquetas se enciman: ahí es un punto
                        // tocable (el nombre va en `aria-label`/`title`); desde
                        // `sm` es la etiqueta completa.
                        "relative block size-3 rounded-full border-2 before:absolute before:-inset-2 before:content-[''] sm:before:hidden shadow-[0_2px_8px_rgb(0_0_0/0.45)] transition-transform hover:z-10 hover:scale-110 focus-visible:z-10 sm:size-auto sm:whitespace-nowrap sm:border sm:px-2.5 sm:py-1 sm:font-mono sm:text-[11px] sm:font-semibold sm:leading-none motion-reduce:transition-none motion-reduce:hover:scale-100",
                        ESTILO_DE_PIN[clase],
                      )}
                    >
                      <span className="hidden sm:inline">{unidad.etiqueta}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
          {sinUbicar.length > 0 && (
            <p className="text-nota text-muted-foreground">
              Sin ubicar en la foto:{" "}
              {sinUbicar.map((unidad, i) => (
                <span key={unidad.unidad_venta_id}>
                  {i > 0 && ", "}
                  <Link
                    href={rutaDeUnidad(proyectoId, unidad.unidad_venta_id)}
                    className="hover:text-primary hover:underline"
                    title={detalleDe(unidad)}
                  >
                    {unidad.etiqueta}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
      ) : (
        // Task 043: cada celda es el enlace al detalle de su unidad. Por eso el
        // contenedor dejó de ser `role="img"` —los hijos de una imagen son
        // presentacionales y el lector de pantalla se tragaría 100 enlaces— y
        // pasó a ser una lista con el mismo resumen en su `aria-label`; cada
        // enlace lleva su propio `aria-label` corto ("PH-03 · Vendida · ver
        // detalle"), y el `title` sigue siendo el tooltip del mouse.
        <ul
          aria-label={etiquetaAria}
          className="grid grid-cols-5 gap-1 sm:grid-cols-10"
        >
          {unidades.map((unidad) => {
            const clase = CLASE_DE_ESTATUS[unidad.estatus] ?? "disponible";
            // Detalle nativo al pasar el mouse, para inspeccionar una unidad
            // sin abrir nada.
            const detalle = detalleDe(unidad);
            const etiquetaEnlace = `${unidad.etiqueta} · ${etiquetaEstatus(unidad.estatus)} · ver detalle`;

            return (
              <li key={unidad.unidad_venta_id} className="flex">
                <Link
                  href={rutaDeUnidad(proyectoId, unidad.unidad_venta_id)}
                  title={detalle}
                  aria-label={etiquetaEnlace}
                  className={cn(
                    "relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-[4px] border text-center leading-none transition-[filter,border-color] hover:border-primary hover:brightness-110 focus-visible:z-10",
                    ESTILO_DE_CELDA[clase],
                  )}
                >
                  {/* A 100 celdas la etiqueta casi siempre se trunca a un par
                      de caracteres — es un criterio de legibilidad deliberado
                      (§1 #10 del task): el color más el `title` cargan el
                      detalle, el texto es un bono cuando cabe. */}
                  <span aria-hidden className="truncate px-0.5 font-mono text-[9px]">
                    {unidad.etiqueta}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Mini
            etiqueta="Vendidas"
            valor={formatoEntero(inventario.vendidas)}
            acento="success"
          />
          <Mini
            etiqueta="Apartadas"
            valor={formatoEntero(inventario.apartadas)}
            acento="warning"
          />
          {/* Sin acento a propósito: San Jerónimo hoy tiene 0 disponibles y
              teñirlo de un color de alerta sugeriría un problema que no
              existe — es simplemente inventario agotado. */}
          <Mini
            etiqueta="Disponibles"
            valor={formatoEntero(inventario.disponibles)}
          />
        </div>

        <Link
          href={`/proyectos/${proyectoId}/inventario`}
          className="text-nota font-medium text-primary underline-offset-4 hover:underline"
        >
          Ver inventario
        </Link>
      </div>
    </section>
  );
}
