/**
 * Cliente con `service_role`: EVITA RLS por completo.
 *
 * Solo para trabajo de sistema (carga histórica, jobs programados) ejecutado en
 * el servidor. Nunca en un componente, nunca en una ruta que responda a una
 * petición de usuario, y jamás en código que llegue al navegador.
 *
 * La variable no lleva prefijo NEXT_PUBLIC_ justamente para que Next no la
 * empaquete al cliente.
 *
 * ---------------------------------------------------------------------------
 * Por qué está en su propio archivo, separado de `crearClienteServidor()`
 * ---------------------------------------------------------------------------
 * Vivía junto con `crearClienteServidor()` en `server.ts`, que importa
 * `next/headers` a nivel de módulo. Ese import se evalúa al **cargar** el
 * archivo, no al llamar a la función que lo usa — así que cualquier módulo
 * que solo necesitara `crearClienteServicio()` (sin cookies, sin sesión)
 * arrastraba `next/headers` de todos modos, y eso revienta fuera de Next:
 * `lib/ingesta/extractor.ts` lo carga `node --experimental-strip-types` desde
 * `lib/pruebas-concurrencia-ingesta.ts` (task 022 Fase B), y `next/headers`
 * no resuelve como módulo de Node a secas.
 *
 * Separar esta función a un archivo sin ningún import de Next es el mismo
 * movimiento que `lib/ingesta/formato.ts` — no repetir código, solo dejar de
 * arrastrar una dependencia que no le toca a quien no la usa.
 * `lib/supabase/server.ts` reexporta esto para quien ya lo importaba de ahí.
 */
export async function crearClienteServicio() {
  const llave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!llave) {
    throw new Error(
      "Falta SUPABASE_SERVICE_ROLE_KEY. Este cliente solo corre en el servidor.",
    );
  }

  // Import dinámico, no `require`: mantiene el módulo fuera del grafo de
  // cualquier bundle de cliente y respeta el ESLint del proyecto.
  const { createClient } = await import("@supabase/supabase-js");

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, llave, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
