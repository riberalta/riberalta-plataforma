"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Boton } from "@/components/ui/boton";
import { FilaDato } from "@/components/ui/fila-dato";
import { rutaDeUnidad } from "@/components/ui/enlace-unidad";
import { aNumero } from "@/lib/fachada/capas";
import { anchoAproximado } from "@/lib/fachada/vista";
import { etiquetaEstatus, varianteEstatus } from "@/lib/etiquetas";
import { formatoMetros, formatoMoneda, formatoPorCobrar, formatoPorcentaje } from "@/lib/formato";

/** La unidad como llega de `lectura.v_fachada_unidades` (numéricos en texto). */
export type UnidadDeFicha = {
  unidadVentaId: string | null;
  clave: string | null;
  etiqueta: string | null;
  estatus: string | null;
  precioLista: string | null;
  cobrado: string | null;
  porCobrar: string | null;
  cobradoEspecie: string | null;
  pctCobrado: string | null;
  m2Interior: string | null;
  m2Exterior: string | null;
  cliente: string | null;
};

/**
 * El panel de la unidad seleccionada. Cada cifra es la de la vista, formateada
 * con `lib/formato.ts`: este componente no suma, no resta ni redondea por su
 * cuenta (un `null` sale como guion, no como cero).
 */
export function FichaUnidad({
  proyectoId,
  unidad,
  ubicacion,
  nota,
  onCerrar,
}: {
  proyectoId: string;
  unidad: UnidadDeFicha;
  /** "Cuerpo X · N2". */
  ubicacion: string;
  nota?: string;
  onCerrar: () => void;
}) {
  const por = formatoPorCobrar(aNumero(unidad.porCobrar));
  const especie = aNumero(unidad.cobradoEspecie);
  const nombre = unidad.etiqueta ?? unidad.clave ?? "Unidad";
  const titulo = useRef<HTMLHeadingElement>(null);
  // Al abrir (o cambiar de unidad) el foco va al encabezado de la ficha.
  useEffect(() => {
    titulo.current?.focus({ preventScroll: true });
  }, [unidad.clave]);

  return (
    <section aria-label={`Ficha de la unidad ${nombre}`} className="space-y-3">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 ref={titulo} tabIndex={-1} className="text-seccion font-semibold leading-tight outline-none">
            {nombre}
          </h2>
          <p className="text-nota text-muted-foreground">{ubicacion}</p>
          {nota && <p className="text-nota text-muted-foreground">{nota}</p>}
        </div>
        <div className="flex items-center gap-2">
          {unidad.estatus && <Badge texto={etiquetaEstatus(unidad.estatus)} variante={varianteEstatus(unidad.estatus)} />}
          <Boton variante="fantasma" aria-label="Cerrar la ficha" onClick={onCerrar} className="min-h-8 px-2">
            ✕
          </Boton>
        </div>
      </header>

      {unidad.cliente && <p className="text-dato">{unidad.cliente}</p>}

      <dl className="divide-y divide-border">
        <FilaDato etiqueta="Precio de lista" valor={formatoMoneda(aNumero(unidad.precioLista))} />
        <FilaDato etiqueta="Cobrado" valor={formatoMoneda(aNumero(unidad.cobrado))} />
        {especie !== null && especie !== 0 && <FilaDato etiqueta="Cobrado en especie" valor={formatoMoneda(especie)} />}
        <FilaDato etiqueta={por.nota ? `Por cobrar (${por.nota})` : "Por cobrar"} valor={por.texto} />
        <FilaDato etiqueta="% cobrado" valor={formatoPorcentaje(aNumero(unidad.pctCobrado))} />
        <FilaDato etiqueta="Interior" valor={formatoMetros(aNumero(unidad.m2Interior))} />
        <FilaDato etiqueta="Exterior" valor={formatoMetros(aNumero(unidad.m2Exterior))} />
      </dl>

      {anchoAproximado(unidad.m2Interior) && (
        <p className="text-nota text-muted-foreground">Sin m² registrados; su ancho en el alzado es aproximado.</p>
      )}

      {unidad.unidadVentaId && (
        <Link
          href={rutaDeUnidad(proyectoId, unidad.unidadVentaId)}
          className="inline-flex min-h-9 w-full items-center justify-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
        >
          Ver la unidad en el inventario
        </Link>
      )}
    </section>
  );
}
