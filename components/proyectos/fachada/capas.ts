import type { ClaseVisual } from "@/lib/fachada/capas";

/**
 * Cómo se ve cada clase visual de la fachada — task 066, Fase 5.
 *
 * `lib/fachada/capas.ts` decide la CLASE de una unidad (vendida, cobro…); aquí
 * vive el estilo de cada clase, con los colores del tema (`success`, `warning`,
 * `info`…) para que el modo claro y el oscuro salgan solos. Cada clase se
 * distingue también por TRAZO o TRAMA, no solo por color (lo mismo que dice la
 * leyenda con palabras): vendida = relleno liso, apartada = rayas y trazo
 * punteado, aportada = puntos, disponible = solo contorno, sin precio = contorno
 * discontinuo.
 *
 * El dorado (`primary`) no se usa: es jerarquía, nunca estado.
 */
export type EstiloClase = {
  /** Clases del rectángulo de la unidad (relleno y trazo). */
  cuerpo: string;
  /** Si la clase se rellena con una trama del SVG (`patrones.tsx`), su `fill`. */
  trama?: string;
  /** Texto sobre la unidad. */
  texto: string;
  /** Relleno proporcional (solo la capa de cobranza). */
  avance?: string;
  /** Variable CSS del tema para pintar la escena 3D. */
  variable: string;
  /** Opacidad en la escena 3D. */
  opacidad3d: number;
};

export const ESTILO_CLASE: Record<ClaseVisual, EstiloClase> = {
  vendida: {
    cuerpo: "fill-success/25 stroke-success",
    texto: "fill-foreground",
    variable: "--success",
    opacidad3d: 0.9,
  },
  apartada: {
    cuerpo: "stroke-warning [stroke-dasharray:4_3]",
    trama: "url(#fx-trama-apartada)",
    texto: "fill-foreground",
    variable: "--warning",
    opacidad3d: 0.75,
  },
  aportada: {
    cuerpo: "stroke-info",
    trama: "url(#fx-trama-aportada)",
    texto: "fill-foreground",
    variable: "--info",
    opacidad3d: 0.8,
  },
  disponible: {
    cuerpo: "fill-transparent stroke-muted-foreground",
    texto: "fill-muted-foreground",
    variable: "--muted-foreground",
    opacidad3d: 0.35,
  },
  cobro: {
    cuerpo: "fill-transparent stroke-chart-5",
    texto: "fill-foreground",
    avance: "fill-chart-5/45",
    variable: "--chart-5",
    opacidad3d: 0.9,
  },
  permuta: {
    cuerpo: "stroke-info",
    trama: "url(#fx-trama-aportada)",
    texto: "fill-muted-foreground",
    variable: "--info",
    opacidad3d: 0.6,
  },
  sincontrato: {
    cuerpo: "fill-transparent stroke-muted-foreground [stroke-dasharray:3_3]",
    texto: "fill-muted-foreground",
    variable: "--muted-foreground",
    opacidad3d: 0.3,
  },
};

/** La terraza o volado: siempre igual, en todas las capas. */
export const ESTILO_VOLADO = "fill-muted-foreground/15 stroke-muted-foreground [stroke-dasharray:2_2]";
