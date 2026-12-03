import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export { crearClienteServicio } from "./servicio";

/**
 * Cliente de Supabase para Server Components y Server Actions.
 *
 * Usa la clave anónima con el JWT del usuario en la cookie. Todo lo que consulte
 * pasa por RLS: si el usuario no puede ver un renglón, la base no lo devuelve.
 * Ese es el punto — el aislamiento no depende de que el código recuerde filtrar.
 */
export async function crearClienteServidor() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Un Server Component no puede escribir cookies. El middleware ya
            // refrescó la sesión, así que ignorarlo aquí es correcto.
          }
        },
      },
    },
  );
}
