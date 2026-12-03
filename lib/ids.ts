/**
 * Validación de identificadores que llegan de la petición — code review del
 * task 019/017.
 *
 * Lógica pura, sin conexión: la comparten los route handlers y las Server
 * Actions, igual que `lib/expediente.ts`. Se prueba con `lib/pruebas-ids.ts`.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ EXISTE
 * ---------------------------------------------------------------------------
 * Todos los ids del producto son `uuid` en Postgres y llegan de un parámetro de
 * ruta o de un `FormData`. Antes de este archivo iban directo a
 * `eq(columna, valor)`, y un id malformado no producía "no encontrado": producía
 * `22P02 invalid input syntax for type uuid`, que en un route handler sale como
 * **500** —no como el 404 que la ruta promete— y en una Server Action llegaba al
 * navegador como texto crudo de Postgres.
 *
 * Las dos consecuencias importan por la misma razón: **distinguen un id
 * malformado de un id válido que no se alcanza.** Quien prueba ids aprende algo
 * de la diferencia, y el 404 uniforme existía justamente para no enseñárselo.
 *
 * No es una validación de seguridad —la frontera es `lib/db/alcance.ts`— sino de
 * forma: recorta la entrada al conjunto de valores que la base puede recibir.
 */

/**
 * El formato canónico de un UUID: 8-4-4-4-12 hexadecimales.
 *
 * No comprueba la versión ni la variante a propósito. Postgres tampoco lo hace
 * —acepta cualquier hexadecimal con esa forma— y el objetivo es aceptar
 * exactamente lo que la base acepta, ni más ni menos. Una regla más estricta
 * aquí rechazaría ids que la base guardó sin problema.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ¿Esto lo puede recibir una columna `uuid` sin que Postgres lance? */
export function esUuid(valor: string): boolean {
  return UUID.test(valor);
}

/**
 * ¿Son todos UUID? Para las rutas y acciones que reciben varios y no tienen nada
 * distinto que decir de cada uno.
 *
 * Un arreglo vacío devuelve `true`, y es lo correcto: "ninguno está mal
 * formado". Que falte un id es una comprobación distinta —y la hace quien
 * llama, porque el mensaje al usuario no es el mismo.
 */
export function todosUuid(...valores: readonly string[]): boolean {
  return valores.every(esUuid);
}
