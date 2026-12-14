"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Boton } from "@/components/ui/boton";
import { cn } from "@/lib/cn";
import { CAPAS, capaPorId, estiloDeUnidad, type IdCapa } from "@/lib/fachada/capas";
import type { GeometriaFachada, UnidadGeo } from "@/lib/fachada/geometria";
import { normalizarClave } from "@/lib/fachada/geometria";
import { resumenDeUnidad } from "@/lib/fachada/resumen-unidad";
import { anchosPorM2, distribuirPorCuerpoYNivel, escenaDe, etiquetaDeNivel } from "@/lib/fachada/vista";
import { etiquetaEstatus } from "@/lib/etiquetas";
import { Alzado2D, ANCHO_ALZADO } from "./alzado-2d";
import type { EstiloEscena } from "./escena-3d";
import { FichaUnidad, type UnidadDeFicha } from "./ficha-unidad";
import { Leyenda } from "./leyenda";
import { PatronesFachada } from "./patrones";

/**
 * La escena 3D es una mejora opcional: `three` vive en su propio chunk, que solo
 * se pide cuando alguien pulsa "Ver en 3D". Ninguna otra pantalla lo descarga.
 */
const Escena3D = dynamic(() => import("./escena-3d"), {
  ssr: false,
  loading: () => (
    <div className="grid h-[22rem] place-items-center rounded-card border bg-card text-dato text-muted-foreground sm:h-[28rem]">
      Cargando la vista 3D…
    </div>
  ),
});

export type UnidadDeFachada = UnidadDeFicha & { lugar: UnidadGeo | null };

/**
 * La fachada comercial: capas, leyenda, alzado por cuerpo y nivel, ficha de la
 * unidad y (opcional) la vista 3D. Recibe la geometría y las unidades ya
 * leídas por el servidor; no consulta nada y no calcula cifras.
 */
export function FachadaComercial({
  proyectoId,
  geometria,
  unidades,
  claveInicial = null,
}: {
  proyectoId: string;
  geometria: GeometriaFachada;
  unidades: UnidadDeFachada[];
  /** La unidad que llega preseleccionada (`?unidad=` desde la ficha): su clave tal como está en `unidades`. */
  claveInicial?: string | null;
}) {
  const [capaId, setCapaId] = useState<IdCapa>("estatus");
  const [seleccionada, setSeleccionada] = useState<string | null>(claveInicial);
  const [en3d, setEn3d] = useState(false);
  const capa = capaPorId(capaId);

  const distribuido = useMemo(() => distribuirPorCuerpoYNivel(geometria, unidades), [geometria, unidades]);
  const { cuerpos } = useMemo(() => anchosPorM2(distribuido, ANCHO_ALZADO), [distribuido]);
  const escena = useMemo(() => (en3d ? escenaDe(geometria, distribuido) : []), [en3d, geometria, distribuido]);
  const estilos = useMemo(() => {
    const r: Record<string, EstiloEscena> = {};
    for (const u of unidades) {
      if (u.clave === null || u.lugar === null) continue;
      const e = estiloDeUnidad(capaId, u);
      r[u.clave] = { clase: e.clase, avance: e.avance };
    }
    return r;
  }, [unidades, capaId]);

  const unidad = useMemo(() => {
    if (seleccionada === null) return null;
    const buscada = normalizarClave(seleccionada);
    return unidades.find((u) => u.clave !== null && normalizarClave(u.clave) === buscada) ?? null;
  }, [seleccionada, unidades]);

  const ubicacion = unidad?.lugar
    ? `${geometria.cuerpos.find((c) => c.id === unidad.lugar?.cuerpo)?.nombre ?? unidad.lugar.cuerpo} · ${etiquetaDeNivel(geometria, unidad.lugar.nivel)}`
    : "";

  // La tarjeta del 3D: ubicación y formato de la unidad, sin calcular nada.
  const resumenDe = useCallback(
    (clave: string) => {
      const buscada = normalizarClave(clave);
      const u = unidades.find((x) => x.clave !== null && normalizarClave(x.clave) === buscada);
      if (!u) return null;
      const lugar = u.lugar;
      const donde = lugar ? `${geometria.cuerpos.find((c) => c.id === lugar.cuerpo)?.nombre ?? lugar.cuerpo} · ${etiquetaDeNivel(geometria, lugar.nivel)}` : "";
      return resumenDeUnidad(u, donde);
    },
    [unidades, geometria],
  );

  const hayAproximadas = useMemo(
    () => cuerpos.some((c) => c.filas.some((f) => f.celdas.some((x) => x.aproximada))),
    [cuerpos],
  );

  // Cerrar (✕ o Escape) devuelve el foco a la celda de la unidad que estaba abierta.
  const cerrar = () => {
    const clave = seleccionada;
    setSeleccionada(null);
    if (clave !== null) {
      document.querySelector<SVGGElement>(`[data-clave="${CSS.escape(clave)}"]`)?.focus();
    }
  };
  // Al llegar con una unidad preseleccionada, el foco va a su celda (el navegador la lleva a la vista).
  useEffect(() => {
    if (claveInicial === null) return;
    document.querySelector<SVGGElement>(`[data-clave="${CSS.escape(claveInicial)}"]`)?.focus();
  }, [claveInicial]);

  const abierta = seleccionada !== null;
  useEffect(() => {
    if (!abierta) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const clave = seleccionada;
      setSeleccionada(null);
      if (clave !== null) document.querySelector<SVGGElement>(`[data-clave="${CSS.escape(clave)}"]`)?.focus();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [abierta, seleccionada]);

  return (
    <div className={cn("space-y-4", unidad && "pb-[55vh] lg:pb-0")}>
      <PatronesFachada />
      {/* Anuncia solo la unidad elegida, no el panel entero. */}
      <p role="status" aria-live="polite" className="sr-only">
        {unidad ? `Unidad ${unidad.etiqueta ?? unidad.clave}, ${unidad.estatus ? etiquetaEstatus(unidad.estatus) : "sin estatus"}` : ""}
      </p>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div role="group" aria-label="Capa de color" className="inline-flex overflow-hidden rounded-[6px] border border-border">
          {CAPAS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === capaId}
              onClick={() => setCapaId(c.id)}
              className={cn(
                "min-h-9 border-r border-border px-4 text-dato last:border-r-0",
                c.id === capaId ? "bg-primary/12 font-semibold text-primary" : "text-muted-foreground hover:bg-elevated hover:text-foreground",
              )}
            >
              {c.nombre}
            </button>
          ))}
        </div>
        <Boton variante="secundario" aria-pressed={en3d} onClick={() => setEn3d((v) => !v)}>
          {en3d ? "Ocultar la vista 3D" : "Ver en 3D"}
        </Boton>
      </div>

      <Leyenda capa={capa} hayAproximadas={hayAproximadas} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* Columna izquierda: el 3D (si está activo) y el alzado; la ficha queda a la derecha de ambos. */}
        <div className="min-w-0 space-y-6">
          {en3d && (
            <div className="space-y-2">
              <Escena3D
                cuerpos={escena}
                contexto={geometria.contexto}
                estilos={estilos}
                seleccionada={seleccionada}
                onSeleccionar={setSeleccionada}
                resumenDe={resumenDe}
              />
              <p className="text-nota text-muted-foreground">
                Arrastra para girar, pasa el cursor sobre una unidad para ver sus datos y haz clic para abrir su ficha. Con teclado, usa el alzado de abajo.
              </p>
            </div>
          )}
          <Alzado2D cuerpos={cuerpos} capa={capaId} seleccionada={seleccionada} onSeleccionar={setSeleccionada} />
        </div>

        <aside
          className={cn(
            "rounded-card border bg-card p-4 shadow-[var(--shadow)]",
            unidad
              ? "fixed inset-x-0 bottom-0 z-30 max-h-[55vh] overflow-y-auto rounded-b-none border-x-0 border-b-0 lg:sticky lg:inset-x-auto lg:top-4 lg:z-auto lg:max-h-none lg:overflow-visible lg:rounded-b-card lg:border-x lg:border-b"
              : "hidden lg:block",
          )}
        >
          {unidad ? (
            <FichaUnidad
              proyectoId={proyectoId}
              unidad={unidad}
              ubicacion={ubicacion}
              nota={unidad.lugar?.nota}
              onCerrar={cerrar}
            />
          ) : (
            <p className="text-dato text-muted-foreground">
              Elige una unidad del alzado para ver su estatus, su cobranza y sus metros.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
