/**
 * Dónde está una unidad en la fachada — task 066, Fase 7.
 *
 * Función pura que responde "¿en qué cuerpo, nivel y hacia dónde queda esta
 * unidad?" con lo que dice la geometría. Es la base de la herramienta
 * `ubicacion_de_unidad` del asistente.
 *
 * 🚨 Sin cifras de dinero: ni precio, ni estatus, ni cobrado. El `nivel` es un
 * piso del edificio, no una cantidad financiera. La geometría guarda solo texto
 * en `pie` y `nota` (el validador rechaza cifras en ellos), así que se pueden
 * citar tal cual.
 *
 * Archivo puro: corre con `node --experimental-strip-types`.
 */

import { lugarDeUnidad, normalizarClave } from "./geometria.ts";
import type { GeometriaFachada } from "./geometria.ts";

export type VistaDeUbicacion = { id: string; hacia: string | null; pie: string | null };

export type UbicacionDeUnidad = {
  encontrada: true;
  clave: string;
  cuerpo: { id: string; nombre: string };
  nivel: number;
  /** "N3", "S1" o la etiqueta de la geometría. */
  nivel_etiqueta: string;
  /** Posición dentro del nivel (0 = izquierda). */
  orden: number;
  /** Lado hacia el que vuela la terraza, si tiene. */
  terraza_hacia: "izq" | "der" | null;
  /** Descriptor de plano ("Penthouse con roof top"), si lo trae la geometría. */
  nota: string | null;
  /** Vistas fotográficas del proyecto que cubren el cuerpo y el nivel de la unidad (y hacia dónde miran). */
  vistas: VistaDeUbicacion[];
  fuente: string;
};

export const FUENTE_UBICACION = "geometría de fachada del proyecto";

function etiquetaDeNivel(geometria: GeometriaFachada, nivel: number): string {
  const n = geometria.niveles.find((x) => x.nivel === nivel);
  if (n?.etiqueta) return n.etiqueta;
  return nivel < 0 ? `S${-nivel}` : `N${nivel}`;
}

/**
 * La ubicación de la unidad de esa clave (comparada normalizada), o `null` si la
 * geometría no la ubica. Una vista cubre la unidad si no restringe cuerpos o
 * incluye el suyo, y no restringe nivel o es el suyo.
 */
export function ubicacionDeClave(geometria: GeometriaFachada, clave: string): UbicacionDeUnidad | null {
  const lugar = lugarDeUnidad(geometria, clave);
  if (lugar === null) return null;
  // La llave TAL COMO está en la geometría, nunca el texto que mandó quien preguntó
  // (el asistente no debe poder meter un número suyo en la respuesta de la herramienta).
  const buscada = normalizarClave(clave);
  const llave = Object.keys(geometria.unidades).find((k) => normalizarClave(k) === buscada) ?? null;
  if (llave === null) return null;
  const cuerpo = geometria.cuerpos.find((c) => c.id === lugar.cuerpo);
  const vistas = (geometria.medios?.vistas ?? [])
    .filter(
      (v) =>
        (v.cuerpos === undefined || v.cuerpos.length === 0 || v.cuerpos.includes(lugar.cuerpo)) &&
        (v.nivel === undefined || v.nivel === lugar.nivel),
    )
    .map((v) => ({ id: v.id, hacia: v.hacia ?? null, pie: v.pie ?? null }));
  return {
    encontrada: true,
    clave: llave,
    cuerpo: { id: lugar.cuerpo, nombre: cuerpo?.nombre ?? lugar.cuerpo },
    nivel: lugar.nivel,
    nivel_etiqueta: etiquetaDeNivel(geometria, lugar.nivel),
    orden: lugar.orden ?? 0,
    terraza_hacia: lugar.volado ?? null,
    nota: lugar.nota ?? null,
    vistas,
    fuente: FUENTE_UBICACION,
  };
}
