"use client";

import type { KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { ariaDeUnidad, estiloDeUnidad, type IdCapa, type UnidadPintable } from "@/lib/fachada/capas";
import type { CuerpoMedido } from "@/lib/fachada/vista";
import { formatoPorcentaje, formatoPorcentajeTruncado } from "@/lib/formato";
import { ESTILO_CLASE, ESTILO_VOLADO } from "./capas";

/** Medidas del dibujo, en unidades del viewBox (el SVG escala al ancho que tenga). */
export const ANCHO_ALZADO = 330;
const MARGEN = 34; // a la izquierda: etiqueta del nivel
const CABEZA = 30; // arriba: nombre del cuerpo
const ALTO_FILA = 40;
const PIE = 22;
const ALTO_CELDA = ALTO_FILA - 8;

/**
 * El alzado de la fachada: un SVG por cuerpo, con una fila por nivel y cada
 * unidad como un rectángulo cuyo ancho sale de sus m² (`lib/fachada/vista.ts`).
 * Es la vista principal y no necesita WebGL.
 *
 * Teclado: cada unidad es un botón enfocable (Tab) que se activa con Enter o
 * Espacio. El foco se dibuja con el anillo del tema (`ring`) y la selección con
 * un contorno grueso, así que ninguno depende del color de la capa.
 */
export function Alzado2D<T extends UnidadPintable>({
  cuerpos,
  capa,
  seleccionada,
  onSeleccionar,
}: {
  cuerpos: CuerpoMedido<T>[];
  capa: IdCapa;
  seleccionada: string | null;
  onSeleccionar: (clave: string) => void;
}) {
  const alAbrir = (e: KeyboardEvent, clave: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSeleccionar(clave);
    }
  };

  return (
    <div className="overflow-x-auto pb-2">
      <div className="grid min-w-[18rem] gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,19rem),1fr))]">
        {cuerpos.map(({ cuerpo, filas, ancho }) => {
          const ancla = cuerpo.ancla;
          const desfase = ancla === "der" ? ANCHO_ALZADO - ancho : ancla === "izq" ? 0 : (ANCHO_ALZADO - ancho) / 2;
          const x0 = MARGEN + desfase;
          const alto = CABEZA + filas.length * ALTO_FILA + PIE;
          const ancho_total = MARGEN + ANCHO_ALZADO + 8;
          const ySuelo = CABEZA + filas.length * ALTO_FILA;
          return (
            <figure key={cuerpo.id} className="m-0 min-w-0">
              <figcaption className="mb-1">
                <h3 className="font-display text-titulo font-medium">{cuerpo.nombre}</h3>
                {cuerpo.azotea && <p className="text-nota text-muted-foreground">{cuerpo.azotea}</p>}
              </figcaption>
              <svg
                viewBox={`0 0 ${ancho_total} ${alto}`}
                role="group"
                aria-label={`Alzado de ${cuerpo.nombre}`}
                className="block h-auto w-full"
              >
                {filas.map((f, i) => {
                  const y = CABEZA + i * ALTO_FILA;
                  return (
                    <g key={f.nivel}>
                      <line
                        x1={MARGEN - 6}
                        y1={y + ALTO_FILA}
                        x2={ancho_total}
                        y2={y + ALTO_FILA}
                        className="stroke-border"
                      />
                      <text x={0} y={y + ALTO_FILA / 2 + 4} className="fill-muted-foreground text-[9.5px]">
                        {f.etiqueta}
                      </text>
                      {f.celdas.map((c) => {
                        const u = c.unidad;
                        const e = estiloDeUnidad(capa, u);
                        const est = ESTILO_CLASE[e.clase];
                        const x = x0 + c.x + 0.75;
                        const w = Math.max(1, c.w - 1.5);
                        const by = y + 4;
                        const sel = seleccionada === c.clave;
                        const valor = e.pct !== null ? formatoPorcentajeTruncado(e.pct) : e.palabra;
                        return (
                          <g
                            key={c.clave}
                            role="button"
                            tabIndex={0}
                            data-clave={c.clave}
                            aria-pressed={sel}
                            aria-label={ariaDeUnidad(capa, u, formatoPorcentaje)}
                            onClick={() => onSeleccionar(c.clave)}
                            onKeyDown={(ev) => alAbrir(ev, c.clave)}
                            className="group cursor-pointer outline-none"
                          >
                            {c.vw > 0.5 && (
                              <rect
                                x={x0 + c.vx}
                                y={by + ALTO_CELDA * 0.4}
                                width={c.vw}
                                height={ALTO_CELDA * 0.6}
                                className={cn("stroke-1", ESTILO_VOLADO)}
                              />
                            )}
                            <rect
                              x={x}
                              y={by}
                              width={w}
                              height={ALTO_CELDA}
                              fill={est.trama}
                              className={cn("stroke-1 transition-[stroke-width] group-hover:stroke-2", est.cuerpo)}
                            />
                            {e.avance !== null && e.avance > 0 && est.avance && (
                              <rect x={x} y={by} width={Math.max(1.5, w * e.avance)} height={ALTO_CELDA} className={est.avance} />
                            )}
                            {c.aproximada && (
                              <line
                                x1={x}
                                y1={by + ALTO_CELDA - 2}
                                x2={x + w}
                                y2={by + ALTO_CELDA - 2}
                                className="pointer-events-none stroke-foreground/70 stroke-[2] [stroke-dasharray:1_3]"
                              />
                            )}
                            {sel && (
                              <rect x={x} y={by} width={w} height={ALTO_CELDA} className="pointer-events-none fill-none stroke-foreground stroke-[2.5]" />
                            )}
                            <rect
                              x={x - 2}
                              y={by - 2}
                              width={w + 4}
                              height={ALTO_CELDA + 4}
                              className="pointer-events-none fill-none stroke-ring stroke-[2.5] opacity-0 group-focus-visible:opacity-100"
                            />
                            {w > 24 && (
                              <text x={x + 6} y={by + 14} className={cn("pointer-events-none stroke-card stroke-[2.5] text-[11px] font-semibold [paint-order:stroke]", est.texto)}>
                                {u.etiqueta ?? c.clave}
                              </text>
                            )}
                            {w > 58 && (
                              <text x={x + 6} y={by + 27} className={cn("pointer-events-none stroke-card stroke-[2.5] text-[10px] [paint-order:stroke]", est.texto)}>
                                {valor}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </g>
                  );
                })}
                <line x1={0} y1={ySuelo} x2={ancho_total} y2={ySuelo} className="stroke-muted-foreground stroke-[1.5]" />
              </svg>
            </figure>
          );
        })}
      </div>
    </div>
  );
}
