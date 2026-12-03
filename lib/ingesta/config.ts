/**
 * Constantes compartidas entre `extractor.ts` y `barrido.ts` — task 022 Fase B.
 *
 * Separadas en su propio módulo, sin lógica, para que las dos partes del
 * mecanismo de reintento —el claim atómico de `procesarCorrida()` y la
 * detección de corridas atoradas de `correrBarrido()`— usen **el mismo**
 * umbral de "esto se ve atorado". Tenerlo escrito dos veces es exactamente
 * cómo empiezan a separarse: el barrido decidiría que una corrida lleva 10
 * minutos parada, y el claim la reclamaría con un umbral de 8, y ninguna de
 * las dos lecturas estaría mal por sí sola.
 */

/**
 * Minutos sin `ultimo_intento_en` actualizado para considerar una corrida
 * atorada y candidata a reencolar.
 */
export const MINUTOS_DE_TIMEOUT_BARRIDO = 10;

/** Intentos antes de rendirse y marcar la corrida en `error`. */
export const INTENTOS_MAXIMOS_BARRIDO = 3;
