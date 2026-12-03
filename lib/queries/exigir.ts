/**
 * `exigirId()` — para las columnas que la introspección tipa nulas y no lo son.
 *
 * ---------------------------------------------------------------------------
 * Por qué existe
 * ---------------------------------------------------------------------------
 * Las 13 vistas de `lectura` salen de `group by` y de `join`, así que sus
 * columnas clave nunca vienen nulas. Pero **una vista no declara `not null`**, y
 * `drizzle-kit pull` no puede saberlo: las tipa todas `string | null`.
 *
 * Eso deja al portador de cada función ante un `string | null` que tiene que
 * volverse `string`, catorce veces. La salida fácil —`?? ""`— es la peligrosa:
 * un id vacío no revienta, **viaja**. Se convierte en una URL
 * `/proyectos//inventario`, en una clave de React que colisiona con la de otra
 * fila, o en un filtro que no empata con nada y pinta una pantalla vacía sin un
 * solo error en la consola. Es exactamente la "verdad engañosa" que el checklist
 * de datos del repo persigue.
 *
 * La otra salida fácil, `!`, apaga al compilador sin dejar rastro en runtime.
 *
 * Esta función hace lo tercero: afirma la invariante **y la verifica**. Si algún
 * día se dispara, no es un caso a manejar — es que la vista cambió de forma, y
 * el mensaje dice cuál.
 */

/** El valor, o un error que nombra la columna. Nunca una cadena vacía. */
export function exigirId(valor: string | null, columna: string): string {
  if (valor === null) {
    throw new Error(
      `${columna} llegó nula. Las columnas clave de lectura.* salen de un ` +
        `group by o un join y no pueden serlo: la vista cambió de forma.`,
    );
  }

  return valor;
}
