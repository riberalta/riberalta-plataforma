import { timingSafeEqual } from "node:crypto";

/**
 * Compara dos secretos sin filtrar por timing — code review del task 022
 * Fase A (hallazgo MEDIUM).
 *
 * `a !== b` sobre cadenas es la única autorización de `/api/ingesta/procesar`
 * y `/api/ingesta/barrido` (no hay sesión de usuario detrás de esas rutas), y
 * la comparación de cortocircuito de JavaScript es, en teoría, observable por
 * timing. La explotabilidad real por red es baja —el jitter de la red domina
 * cualquier diferencia de nanosegundos— pero es el único candado de dos rutas
 * que disparan escritura en `ingesta.renglones`, así que se cierra con la
 * primitiva correcta en vez de argumentar que el riesgo es pequeño.
 *
 * `timingSafeEqual` exige buffers de la MISMA longitud — por eso el guardado
 * de longitud va primero. Comparar longitudes con `!==` sigue siendo
 * técnicamente observable por timing, pero filtrar cuántos caracteres tiene
 * el secreto correcto no sirve de nada a quien ataca: no revela ni una letra
 * de su contenido.
 */
export function secretosCoinciden(recibido: string, esperado: string): boolean {
  const bufferRecibido = Buffer.from(recibido);
  const bufferEsperado = Buffer.from(esperado);

  if (bufferRecibido.length !== bufferEsperado.length) return false;

  return timingSafeEqual(bufferRecibido, bufferEsperado);
}
