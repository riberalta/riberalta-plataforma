import type { ContextoGeo, Punto } from "./geometria.ts";

/**
 * El contexto de la vista 3D (terreno, calles, arbolado) como datos puros —
 * task 066, Fase 9. Sin three.js: `motor-3d.ts` solo dibuja lo que esto devuelve.
 *
 * Sistema de coordenadas: un punto del plano `[x, z]` (predio, calles, árboles)
 * es el MISMO plano que `planta.x/z` de los cuerpos. `motor-3d` coloca cada
 * cuerpo en `(origen.x, 0, origen.z)`, así que el punto `[x, z]` del contexto va
 * al mundo en `(x, 0, z)`, sin inversión de ejes.
 *
 * 🚨 Sin cifras de dinero: solo posiciones en metros.
 */

export type Arbol = { x: number; z: number; alto: number; radio: number };
export type CalleEnPlano = { nombre: string; x: number; z: number; rumbo: number };
export type LimitesPlano = { x0: number; x1: number; z0: number; z1: number };

/** Margen del suelo neutro cuando no hay predio, en metros. */
export const MARGEN_SUELO = 2;
/** Tope global de árboles: un `cada` diminuto no debe colgar el navegador. */
const MAX_ARBOLES = 400;

const finito = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const esPunto = (p: unknown): p is Punto => Array.isArray(p) && p.length === 2 && finito(p[0]) && finito(p[1]);

/**
 * Los árboles: los de la hilera (de `x0` a `x1`, uno cada `cada` metros, alternando
 * 3 m de fondo y variando el alto) más los puntuales.
 */
export function arbolesDe(contexto: ContextoGeo | undefined): Arbol[] {
  const salida: Arbol[] = [];
  const h = contexto?.arbolado?.hilera;
  if (h && finito(h.z) && finito(h.x0) && finito(h.x1) && finito(h.cada) && h.cada > 0) {
    for (let x = h.x0, i = 0; x <= h.x1 && salida.length < MAX_ARBOLES; x += h.cada, i++) {
      salida.push({ x, z: h.z + (i % 2) * 3, alto: 7 + (i % 3), radio: 2.6 + (i % 2) * 0.5 });
    }
  }
  // Un solo tope global: hilera + puntuales no pasan de MAX_ARBOLES.
  const puntos = (contexto?.arbolado?.puntos ?? []).filter(esPunto);
  for (let i = 0; i < puntos.length && salida.length < MAX_ARBOLES; i++) {
    salida.push({ x: puntos[i]![0], z: puntos[i]![1], alto: 7 + (i % 3), radio: 2.6 + (i % 2) * 0.5 });
  }
  return salida;
}

/**
 * El polígono del suelo: el predio si trae al menos 3 puntos; si no, un
 * rectángulo alrededor de `limites` con `MARGEN_SUELO` metros de margen.
 */
export function sueloDe(contexto: ContextoGeo | undefined, limites: LimitesPlano | null): Punto[] {
  const predio = (contexto?.predio ?? []).filter(esPunto);
  if (predio.length >= 3) return predio;
  if (!limites) return [];
  const m = MARGEN_SUELO;
  return [
    [limites.x0 - m, limites.z0 - m],
    [limites.x1 + m, limites.z0 - m],
    [limites.x1 + m, limites.z1 + m],
    [limites.x0 - m, limites.z1 + m],
  ];
}

/** Las calles con su posición en el plano y el rumbo en grados (0 si no trae). */
export function callesDe(contexto: ContextoGeo | undefined): CalleEnPlano[] {
  return (contexto?.calles ?? [])
    .filter((c) => typeof c.nombre === "string" && c.nombre.trim() !== "" && esPunto(c.en))
    .map((c) => ({ nombre: c.nombre, x: c.en[0], z: c.en[1], rumbo: finito(c.rumbo) ? c.rumbo : 0 }));
}
