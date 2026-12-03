import type { NextRequest } from "next/server";
import { actualizarSesion } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return await actualizarSesion(request);
}

export const config = {
  matcher: [
    // Todo menos estáticos, imágenes, y las rutas de ingesta con secreto
    // compartido (task 022 §A.7): esas dos NO llevan sesión de usuario a
    // propósito — el disparo directo de `dispararProcesamiento()` y el
    // barrido de `pg_cron` son peticiones servidor-a-servidor sin cookies,
    // y este middleware las redirigía a /login antes de que la ruta pudiera
    // siquiera validar su propio secreto. Bug real, encontrado probando la
    // subida contra producción el 2-sep-2026 — ninguna corrida había podido
    // procesarse nunca.
    //
    // 🚨 `api/ingesta/` lleva la diagonal final a propósito (corregido en
    // code review independiente, 2-sep-2026): sin ella, la negación de
    // Next.js es un match de subcadena, no de segmento de ruta — una ruta
    // futura como `/api/ingestable` o `/api/ingesta-publica` habría quedado
    // excluida del middleware de sesión por accidente, sin que nadie lo
    // pidiera. Las dos rutas reales (`procesar`, `barrido`) siempre traen
    // algo después de la diagonal, así que esto no cambia nada hoy.
    //
    // `api/telegram/webhook` (task 037) es otra ruta servidor-a-servidor sin
    // sesión de usuario: Telegram llama al webhook directo, sin cookies —
    // se autentica con `X-Telegram-Bot-Api-Secret-Token`, no con la sesión
    // de Supabase.
    //
    // 🚨 A diferencia de `api/ingesta/`, esta NO lleva la diagonal final —
    // y aquí SÍ importa al revés: `api/ingesta/` excluye un directorio
    // (`procesar`, `barrido`, siempre con algo después de la diagonal);
    // `api/telegram/webhook` es la ruta hoja misma, sin hijos, así que la
    // petición real llega como `/api/telegram/webhook` **sin** diagonal
    // final. Con `api/telegram/webhook/` (como se escribió al principio,
    // copiando el patrón de `api/ingesta/` sin notar la diferencia) la
    // negación nunca hacía match contra esa ruta exacta y el middleware
    // seguía redirigiendo a `/login` — encontrado probando el webhook de
    // punta a punta contra el dev server, no leyendo el código. `(?:/|$)`
    // exige que "webhook" sea el segmento completo (fin de ruta o seguido
    // de diagonal), no un prefijo de subcadena — mismo cuidado que ya
    // motivó la diagonal de `api/ingesta/`, aplicado en la dirección que
    // esta ruta necesita.
    "/((?!_next/static|_next/image|favicon.ico|api/ingesta/|api/telegram/webhook(?:/|$)|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
