"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ContextoGeo } from "@/lib/fachada/geometria";
import type { ResumenUnidad } from "@/lib/fachada/resumen-unidad";
import type { CuerpoEscena } from "@/lib/fachada/vista";
import { crearMotor3D, soportaWebGL, type EstiloEscena, type Motor3D } from "./motor-3d";

export type { EstiloEscena };

/**
 * La fachada en 3D — mejora OPCIONAL sobre el alzado 2D (que es la vista
 * principal y funciona sin WebGL). `three` entra por `motor-3d.ts`, y este
 * archivo solo se importa de forma dinámica desde `fachada-comercial.tsx`
 * cuando alguien pulsa "Ver en 3D": ninguna otra pantalla descarga `three`.
 * Un `<canvas>` no es enfocable: lo que aquí se hace con el ratón (girar, tocar
 * una unidad) se hace con teclado en el alzado.
 */
export default function Escena3D({
  cuerpos,
  contexto,
  estilos,
  seleccionada,
  onSeleccionar,
  resumenDe,
}: {
  cuerpos: CuerpoEscena[];
  contexto?: ContextoGeo;
  estilos: Record<string, EstiloEscena>;
  seleccionada: string | null;
  onSeleccionar: (clave: string) => void;
  /** La tarjeta de la unidad bajo el cursor; ya viene formateada (esta escena no calcula cifras). */
  resumenDe: (clave: string) => ResumenUnidad | null;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const motor = useRef<Motor3D | null>(null);
  const alTocar = useRef(onSeleccionar);
  const armarResumen = useRef(resumenDe);
  // El estado solo cambia con la unidad; la posición del cursor va por ref para no renderizar en cada cuadro.
  const [tarjeta, setTarjeta] = useState<{ clave: string; resumen: ResumenUnidad } | null>(null);
  const tarjetaEl = useRef<HTMLDivElement>(null);
  const cursor = useRef({ x: 0, y: 0, ancho: 0, alto: 0 });
  const MARGEN = 16;
  // Coloca la tarjeta con su tamaño real: a la derecha del cursor si cabe (si no, a la izquierda)
  // y debajo si cabe (si no, encima), siempre dentro del contenedor.
  const colocar = () => {
    const el = tarjetaEl.current;
    if (!el) return;
    const { x, y, ancho, alto } = cursor.current;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const izq = x + MARGEN + w > ancho ? x - MARGEN - w : x + MARGEN;
    const arr = y + MARGEN + h > alto ? y - MARGEN - h : y + MARGEN;
    el.style.left = `${Math.max(4, Math.min(izq, ancho - w - 4))}px`;
    el.style.top = `${Math.max(4, Math.min(arr, alto - h - 4))}px`;
  };
  // Este componente solo existe en el navegador (`ssr: false`), así que se puede preguntar en el render.
  const [sinWebGLInicial] = useState(() => !soportaWebGL());
  const [fallaMotor, setFallaMotor] = useState(false);
  const sinWebGL = sinWebGLInicial || fallaMotor;
  // El modo claro/oscuro cambia `data-mode` en <html>: cada cambio repinta los colores.
  const [modo, setModo] = useState(0);

  useEffect(() => {
    alTocar.current = onSeleccionar;
    armarResumen.current = resumenDe;
  }, [onSeleccionar, resumenDe]);

  useEffect(() => {
    const o = new MutationObserver(() => setModo((n) => n + 1));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    return () => o.disconnect();
  }, []);

  // La escena se arma una vez por geometría.
  useEffect(() => {
    const host = contenedor.current;
    if (!host || sinWebGL) return;
    const creado = crearMotor3D(
      host,
      cuerpos,
      contexto,
      (clave) => alTocar.current(clave),
      (clave, x, y) => {
        if (clave === null) return setTarjeta(null);
        // La posición es del cursor en la pantalla; se pasa a coordenadas del contenedor.
        const r = host.getBoundingClientRect();
        cursor.current = { x: x - r.left, y: y - r.top, ancho: r.width, alto: r.height };
        setTarjeta((previa) => {
          if (previa?.clave === clave) return previa;
          const resumen = armarResumen.current(clave);
          return resumen ? { clave, resumen } : null;
        });
        colocar();
      },
    );
    motor.current = creado;
    // WebGL parecía disponible pero el renderer no se pudo crear: mismo aviso.
    if (!creado) queueMicrotask(() => setFallaMotor(true));
    return () => {
      creado?.destruir();
      motor.current = null;
      setTarjeta(null);
    };
  }, [cuerpos, contexto, sinWebGL]);

  // Los colores siguen a la capa, a la selección y al modo.
  useEffect(() => {
    motor.current?.pintar(estilos, seleccionada);
  }, [estilos, seleccionada, modo, cuerpos, contexto]);

  // Al aparecer o cambiar de unidad, se mide la tarjeta real antes de pintarla.
  useLayoutEffect(() => {
    colocar();
  });

  if (sinWebGL) {
    return (
      <p className="rounded-card border bg-card p-4 text-dato text-muted-foreground">
        Este navegador no puede mostrar la vista 3D. El alzado tiene la misma información.
      </p>
    );
  }
  return (
    <div className="relative h-[22rem] w-full overflow-hidden rounded-card border bg-card sm:h-[28rem]">
      <div ref={contenedor} className="h-full w-full" />
      {tarjeta && (
        <div
          ref={tarjetaEl}
          aria-hidden="true"
          style={{ left: 0, top: 0, width: 224 }}
          className="pointer-events-none absolute z-10 rounded-card border bg-popover p-3 text-dato shadow-[var(--shadow)]"
        >
          <p className="font-semibold leading-tight">{tarjeta.resumen.titulo}</p>
          <p className="text-nota text-muted-foreground">{tarjeta.resumen.subtitulo}</p>
          <dl className="mt-2 space-y-0.5">
            {tarjeta.resumen.filas.map((f) => (
              <div key={f.etiqueta} className="flex justify-between gap-2 text-nota">
                <dt className="text-muted-foreground">{f.etiqueta}</dt>
                <dd className="text-right tabular-nums">{f.valor}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-nota text-primary">{tarjeta.resumen.pie}</p>
        </div>
      )}
    </div>
  );
}
