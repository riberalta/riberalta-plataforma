/**
 * Los dos convertidores que toda función de `lib/queries/` necesita.
 *
 * Vivían dentro de `lectura.ts`. Salieron aquí en el task 019 Task 1.5 por dos
 * razones: los va a usar cada función portada, y este módulo **sí se puede
 * cargar desde `node --experimental-strip-types`** —no importa `next/headers`—
 * así que las pruebas del transporte los ejercen de verdad en vez de replicarlos.
 *
 * ---------------------------------------------------------------------------
 * La distinción entre los dos es de SEGURIDAD DE DATOS, no de estilo
 * ---------------------------------------------------------------------------
 * `Number(null)` es `0`. Aplicar `numero()` a una columna que SQL puede devolver
 * nula convierte "no hay dato" en la afirmación financiera "vale cero" —
 * exactamente lo que `formato.ts` se cuidó de evitar y lo que `v_pyl` codifica
 * con `case when` en vez de `coalesce`.
 *
 * Regla para elegir: en Postgres, dentro de un grupo que existe,
 * `count(*) filter (...)` sin coincidencias da **0**, pero
 * `sum(...) filter (...)` sin coincidencias da **NULL**. Y `sum(x)` es NULL si
 * todos los `x` lo son — el caso de un proyecto cuyas unidades aún no tienen
 * `precio_lista` cargado, que es nullable (`004:111`).
 *
 * ---------------------------------------------------------------------------
 * Por qué NO desaparecen con Drizzle (task 019)
 * ---------------------------------------------------------------------------
 * Al contrario: hacen más falta. PostgREST entregaba los `numeric` como número
 * de JSON; `postgres-js` los entrega como **cadena**, para no perder precisión
 * en valores que exceden el `number` de JavaScript. Un `v_inventario` real llega
 * hoy con `unidadesVenta: number` (es `int`) pero `m2Totales: string` (es
 * `numeric`). Lo que cambia con Drizzle no es la necesidad del cast: es que
 * ahora el compilador señala dónde hace falta, en vez de un comentario.
 */

/** Para columnas que SQL nunca devuelve nulas: conteos y agregados con coalesce. */
export function numero(valor: unknown): number {
  return Number(valor);
}

/** Para todo lo demás. Un null que llega, sale null y se pinta `—`. */
export function numeroONull(valor: unknown): number | null {
  return valor == null ? null : Number(valor);
}
