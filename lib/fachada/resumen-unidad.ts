import { etiquetaEstatus } from "../etiquetas.ts";
import { formatoMetros, formatoMoneda, formatoPorCobrar, formatoPorcentaje } from "../formato.ts";
import { aNumero } from "./capas.ts";

/**
 * La tarjeta corta de una unidad al pasar el cursor en el 3D — task 066, Fase 9.
 *
 * 🚨 Regla 2: solo FORMATEA lo que ya trae `lectura.v_fachada_unidades`, igual que
 * la ficha (`ficha-unidad.tsx`): no calcula $/m², sumas ni redondeos propios y un
 * `null` sale como guion. No incluye al cliente.
 */

/** Los campos de `UnidadDeFicha` que usa la tarjeta (numéricos en texto). */
export type UnidadParaResumen = {
  clave: string | null;
  etiqueta: string | null;
  estatus: string | null;
  precioLista: string | null;
  porCobrar: string | null;
  pctCobrado: string | null;
  m2Interior: string | null;
  m2Exterior: string | null;
};

export type ResumenUnidad = {
  titulo: string;
  subtitulo: string;
  filas: { etiqueta: string; valor: string }[];
  pie: string;
};

export function resumenDeUnidad(unidad: UnidadParaResumen, ubicacion: string): ResumenUnidad {
  const por = formatoPorCobrar(aNumero(unidad.porCobrar));
  const estatus = unidad.estatus ? etiquetaEstatus(unidad.estatus) : "Sin estatus";
  return {
    titulo: unidad.etiqueta ?? unidad.clave ?? "Unidad",
    subtitulo: ubicacion ? `${ubicacion} · ${estatus}` : estatus,
    filas: [
      { etiqueta: "Interior", valor: formatoMetros(aNumero(unidad.m2Interior)) },
      { etiqueta: "Exterior", valor: formatoMetros(aNumero(unidad.m2Exterior)) },
      { etiqueta: "Precio de lista", valor: formatoMoneda(aNumero(unidad.precioLista)) },
      { etiqueta: "% cobrado", valor: formatoPorcentaje(aNumero(unidad.pctCobrado)) },
      { etiqueta: por.nota ? `Por cobrar (${por.nota})` : "Por cobrar", valor: por.texto },
    ],
    pie: "Clic para abrir la ficha",
  };
}
