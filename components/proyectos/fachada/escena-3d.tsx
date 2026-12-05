"use client";

import { useEffect, useRef, useState } from "react";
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
  estilos,
  seleccionada,
  onSeleccionar,
}: {
  cuerpos: CuerpoEscena[];
  estilos: Record<string, EstiloEscena>;
  seleccionada: string | null;
  onSeleccionar: (clave: string) => void;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const motor = useRef<Motor3D | null>(null);
  const alTocar = useRef(onSeleccionar);
  // Este componente solo existe en el navegador (`ssr: false`), así que se puede preguntar en el render.
  const [sinWebGLInicial] = useState(() => !soportaWebGL());
  const [fallaMotor, setFallaMotor] = useState(false);
  const sinWebGL = sinWebGLInicial || fallaMotor;
  // El modo claro/oscuro cambia `data-mode` en <html>: cada cambio repinta los colores.
  const [modo, setModo] = useState(0);

  useEffect(() => {
    alTocar.current = onSeleccionar;
  }, [onSeleccionar]);

  useEffect(() => {
    const o = new MutationObserver(() => setModo((n) => n + 1));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    return () => o.disconnect();
  }, []);

  // La escena se arma una vez por geometría.
  useEffect(() => {
    const host = contenedor.current;
    if (!host || sinWebGL) return;
    const creado = crearMotor3D(host, cuerpos, (clave) => alTocar.current(clave));
    motor.current = creado;
    // WebGL parecía disponible pero el renderer no se pudo crear: mismo aviso.
    if (!creado) queueMicrotask(() => setFallaMotor(true));
    return () => {
      creado?.destruir();
      motor.current = null;
    };
  }, [cuerpos, sinWebGL]);

  // Los colores siguen a la capa, a la selección y al modo.
  useEffect(() => {
    motor.current?.pintar(estilos, seleccionada);
  }, [estilos, seleccionada, modo, cuerpos]);

  if (sinWebGL) {
    return (
      <p className="rounded-card border bg-card p-4 text-dato text-muted-foreground">
        Este navegador no puede mostrar la vista 3D. El alzado tiene la misma información.
      </p>
    );
  }
  return <div ref={contenedor} className="h-[22rem] w-full overflow-hidden rounded-card border bg-card sm:h-[28rem]" />;
}
