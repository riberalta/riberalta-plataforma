/**
 * A dónde se puede mandar a alguien después de autenticarse — 11-ago-2026.
 *
 * ---------------------------------------------------------------------------
 * 🚨 POR QUÉ EXISTE, Y POR QUÉ EN UN SOLO ARCHIVO
 * ---------------------------------------------------------------------------
 * El parámetro `siguiente` viaja en la URL, o sea que **lo escribe quien manda
 * el enlace**, y lo consumen dos flujos distintos: el formulario de acceso
 * (`app/actions/auth.ts`) y el callback del correo (`app/auth/callback/route.ts`).
 *
 * Los dos redirigen con él, y hasta hoy cada uno lo validaba a su manera —uno
 * con `startsWith("/")`, el otro sin nada—. `startsWith("/")` **no alcanza**:
 *
 *   new URL("//evil.mx/phish", "https://riberalta.app/login").href
 *   → "https://evil.mx/phish"
 *
 * Dos barras al principio no son una ruta, son una URL sin protocolo. Así que
 * `?siguiente=//evil.mx/phish` producía esto: la víctima recibe un enlace al
 * dominio real, escribe su contraseña real en la pantalla real, y **después del
 * acceso exitoso** el navegador la deja en el sitio del atacante, con la
 * apariencia de haber pasado por un login legítimo. Es la forma más limpia de
 * robar una sesión, y la más difícil de sospechar.
 *
 * Vive aquí y no en cada flujo porque el defecto se produjo exactamente así: el
 * code review del task 008 corrigió el callback y dejó el formulario de acceso
 * —el que de verdad importa, porque ahí sí hay credenciales de por medio—. Dos
 * sitios que dicen lo mismo hasta que uno cambia, que es el bug recurrente de
 * este proyecto en su versión de seguridad.
 *
 * Se prueba con `lib/pruebas-redireccion.ts`.
 */

/**
 * La ruta pedida si es interna, o `/`.
 *
 * ---------------------------------------------------------------------------
 * Lo que exige, y por qué cada cosa
 * ---------------------------------------------------------------------------
 * - **Empieza con una sola barra.** `/(?!\/)` — una es ruta, dos es host.
 * - **No trae contrabarras.** Algunos navegadores tratan `\` como `/` al
 *   normalizar, así que `/\evil.mx` puede acabar siendo `//evil.mx`.
 * - **No trae caracteres de control ni espacios en blanco.** `/%09/evil.mx` y
 *   sus parientes existen porque algunos parsers recortan tabuladores y saltos
 *   de línea *antes* de mirar la forma, y entonces lo que se validó no es lo
 *   que se navega. Se rechaza en vez de recortar: recortar es adivinar.
 *
 * **Puede traer query string** —`/proyectos/x/trazabilidad?partida=…`— y eso es
 * deliberado desde el task 008: sin ello, quien recibe una liga compartida y no
 * tiene sesión aterriza después del login en la página sin filtros, que vacía
 * justo la promesa de poder compartir un renglón.
 *
 * Devuelve `/` y no lanza: un `siguiente` inválido no es un error del usuario,
 * es alguien intentando algo, y la respuesta correcta es llevarlo a su inicio
 * sin decirle nada.
 */
export function rutaInternaSegura(pedido: string | null | undefined): string {
  if (!pedido) return "/";

  // Control, espacio y DEL en cualquier posición, no solo al principio: el
  // objetivo es que lo que se valida y lo que se navega sean la misma cadena.
  // Escritos con escapes y no literales, igual que en `nombreSeguro()`: un
  // carácter de control pegado en el código es invisible en el diff.
  if (/[\u0000-\u0020\u007f]/.test(pedido)) return "/";
  if (pedido.includes("\\")) return "/";
  if (!/^\/(?!\/)/.test(pedido)) return "/";

  return pedido;
}
