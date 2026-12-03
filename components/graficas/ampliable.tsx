"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Dialogo } from "@/components/ui/dialogo";
import { cn } from "@/lib/cn";

/**
 * El marco de una gráfica que se amplía al hacer clic — task 043.
 *
 * Pedido de Alex: "en el resumen, cuando le damos clic a una gráfica, que se
 * haga grande para ver a detalle qué está pasando". Vive aquí, detrás de
 * `MarcoGrafica`, para que TODA gráfica de la app lo herede sin tocarla.
 *
 * `MarcoGrafica` sigue siendo de servidor: arma la leyenda y la gráfica y las
 * pasa ya renderizadas (`ReactNode`). Este componente las pinta dos veces —
 * en la tarjeta y, solo mientras el diálogo está abierto, dentro de él. Es
 * presentación pura: no recalcula nada (regla 2); la versión grande es el
 * mismo `<svg>` con `viewBox`, estirado al ancho del diálogo.
 *
 * ---------------------------------------------------------------------------
 * Ids duplicados
 * ---------------------------------------------------------------------------
 * Las gráficas SVG traen `<title id>`/`<desc id>` (de `useId()` en el
 * servidor) y `aria-labelledby` apuntando a ellos. La copia del diálogo
 * trae los MISMOS ids, y un `aria-labelledby` resuelve al primero del
 * documento. Por eso, antes de pintar, `sufijarIds()` renombra cada id de la
 * copia (`…--ampliada`) y reescribe las referencias internas que apuntaban a
 * él; las referencias a ids de fuera de la copia se quedan como están. Corre
 * en cada render con el diálogo abierto y es idempotente: si React vuelve a
 * escribir un id (datos nuevos), se vuelve a sufijar. React no reescribe un
 * atributo cuyo prop no cambió, así que el renombre no pelea con él.
 */

const SUFIJO_ID = "--ampliada";

/** Atributos que contienen ids (lista separada por espacios). */
const ATRIBUTOS_DE_ID = [
  "aria-labelledby",
  "aria-describedby",
  "aria-controls",
  "aria-owns",
  "aria-details",
  "aria-errormessage",
  "aria-activedescendant",
  "for",
  "headers",
] as const;

/** Atributos de presentación SVG que pueden apuntar a un `<defs>` con `url(#id)`. */
const ATRIBUTOS_DE_URL = [
  "fill",
  "stroke",
  "clip-path",
  "mask",
  "filter",
  "marker-start",
  "marker-mid",
  "marker-end",
] as const;

/**
 * Un clic dentro de algo interactivo (una liga a la unidad, un botón) es de
 * ese elemento, no una petición de ampliar.
 */
const INTERACTIVOS =
  "a, button, input, select, textarea, summary, label, [role='button'], [role='link'], [tabindex]:not([tabindex='-1'])";

function sufijarIds(raiz: HTMLElement): void {
  const propios = new Set<string>();
  raiz.querySelectorAll("[id]").forEach((el) => {
    const yaSufijado = el.id.endsWith(SUFIJO_ID);
    propios.add(yaSufijado ? el.id.slice(0, -SUFIJO_ID.length) : el.id);
    if (!yaSufijado) el.id = `${el.id}${SUFIJO_ID}`;
  });
  if (propios.size === 0) return;

  const renombrar = (id: string) => (propios.has(id) ? `${id}${SUFIJO_ID}` : id);

  for (const atributo of ATRIBUTOS_DE_ID) {
    raiz.querySelectorAll(`[${atributo}]`).forEach((el) => {
      const actual = el.getAttribute(atributo) ?? "";
      const nuevo = actual.split(/\s+/).filter(Boolean).map(renombrar).join(" ");
      if (nuevo !== actual) el.setAttribute(atributo, nuevo);
    });
  }

  for (const atributo of ATRIBUTOS_DE_URL) {
    raiz.querySelectorAll(`[${atributo}*='url(#']`).forEach((el) => {
      const actual = el.getAttribute(atributo) ?? "";
      const nuevo = actual.replace(/url\(#([^)]+)\)/g, (_, id: string) => `url(#${renombrar(id)})`);
      if (nuevo !== actual) el.setAttribute(atributo, nuevo);
    });
  }

  raiz.querySelectorAll("[href^='#']").forEach((el) => {
    const actual = el.getAttribute("href") ?? "";
    const nuevo = `#${renombrar(actual.slice(1))}`;
    if (nuevo !== actual) el.setAttribute("href", nuevo);
  });
}

/** `maximize-2` de Lucide (ISC), inline como los de `components/ui/icono.tsx`. */
function IconoAmpliar() {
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
      className="size-3.5"
    >
      <path d="M15 3h6v6" />
      <path d="m21 3-7 7" />
      <path d="m3 21 7-7" />
      <path d="M9 21H3v-6" />
    </svg>
  );
}

export function GraficaAmpliable({
  titulo,
  descripcion,
  pie,
  className,
  children,
}: {
  titulo: string;
  descripcion?: string;
  /** La leyenda, ya renderizada por `MarcoGrafica`. Se pinta en los dos lugares. */
  pie?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const refBoton = useRef<HTMLButtonElement>(null);
  const refAmpliada = useRef<HTMLDivElement>(null);
  const estuvoAbierto = useRef(false);

  // Sin dependencias a propósito: cada render con la copia montada.
  useLayoutEffect(() => {
    if (abierto && refAmpliada.current) sufijarIds(refAmpliada.current);
  });

  // El foco vuelve al botón "Ampliar" — también cuando se abrió con un clic
  // en la gráfica, que no es enfocable y dejaría el foco en `<body>`. El
  // efecto de `Dialogo` (hijo) corre antes que este, así que `close()` ya pasó.
  useEffect(() => {
    if (abierto) {
      estuvoAbierto.current = true;
      return;
    }
    if (estuvoAbierto.current) {
      estuvoAbierto.current = false;
      refBoton.current?.focus();
    }
  }, [abierto]);

  function alHacerClic(evento: MouseEvent<HTMLDivElement>) {
    if (evento.defaultPrevented) return;
    if ((evento.target as Element).closest(INTERACTIVOS)) return;
    // Quien está seleccionando una cifra para copiarla no pidió un diálogo.
    if (window.getSelection()?.toString()) return;
    setAbierto(true);
  }

  return (
    <figure
      className={cn("relative rounded-card border bg-card p-4 shadow-[var(--shadow)]", className)}
    >
      <figcaption className="mb-3 pr-10 sm:pr-24">
        <p className="text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
          {titulo}
        </p>
        {descripcion && <p className="mt-0.5 text-nota text-muted-foreground">{descripcion}</p>}
      </figcaption>

      <button
        ref={refBoton}
        type="button"
        onClick={() => setAbierto(true)}
        aria-haspopup="dialog"
        aria-label={`Ampliar gráfica: ${titulo}`}
        title="Ampliar"
        className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-[6px] px-2 py-1.5 text-micro text-muted-foreground hover:bg-elevated hover:text-foreground"
      >
        <span className="hidden sm:inline">Ampliar</span>
        <IconoAmpliar />
      </button>

      {/*
        El clic sobre la gráfica es un atajo para el ratón; el camino de
        teclado y de lector de pantalla es el botón "Ampliar" de arriba, por
        eso este contenedor no es enfocable ni lleva rol.
      */}
      <div onClick={alHacerClic} className="cursor-zoom-in">
        {children}
      </div>

      {pie}

      <Dialogo
        abierto={abierto}
        onCerrar={() => setAbierto(false)}
        titulo={titulo}
        tamano="grande"
        cerrarConFondo
      >
        {abierto ? (
          <div
            ref={refAmpliada}
            // Las gráficas SVG ya son `w-full h-auto` con `viewBox`: aquí solo
            // se quita el tope de ancho que algunas traen (la dona, 220 px) y
            // se acota el alto para que una figura cuadrada no exceda la
            // pantalla — con `preserveAspectRatio` por default se centra.
            className="[&_svg]:max-h-[62vh] [&_svg]:max-w-none"
          >
            {descripcion && (
              <p className="mb-3 text-nota text-muted-foreground">{descripcion}</p>
            )}
            {children}
            {pie}
          </div>
        ) : null}
      </Dialogo>
    </figure>
  );
}
