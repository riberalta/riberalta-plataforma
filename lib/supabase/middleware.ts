import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Rutas que no exigen sesión. */
const PUBLICAS = [
  "/login",
  "/recuperar",
  "/auth/callback",
  "/auth/error",
  // Task 013 Fase 4: avisos legales, enlazados desde /login y desde el pie
  // de la barra — tienen que verse sin sesión en los dos casos.
  "/aviso-de-privacidad",
  "/terminos",
];

/**
 * Extrae el `proyectoId` de una URL `/proyectos/<uuid>(/...)?` — task 022,
 * 2-sep-2026. `app/(protegido)/layout.tsx` está por ENCIMA del segmento
 * dinámico `[proyectoId]`, así que Next no le pasa ese `params`; sin este
 * header no tiene forma de saber qué proyecto se está viendo y caía por
 * completo en la cookie `proyecto` — que puede no existir (sesión nueva) o
 * apuntar a otro proyecto (liga directa a uno distinto al último elegido).
 * Encabezado y barra lateral terminaban mostrando y enlazando al proyecto
 * equivocado mientras la página central sí mostraba el correcto.
 */
const RUTA_PROYECTO = /^\/proyectos\/([0-9a-fA-F-]{36})(?:\/|$)/;

// `/nueva-contrasena` y `/sin-perfil` no aparecen arriba a propósito: exigen
// sesión, así que la regla de abajo ya las deja pasar. Lo que sí hizo falta fue
// que `requiereSesion()` mandara a `/sin-perfil` —y no a `/login`— a quien
// tiene sesión sin perfil. Enviarlo a `/login` producía un bucle: el middleware
// veía la sesión válida y lo devolvía a `/`. Es el estado normal de todo
// invitado recién dado de alta en `auth.users`, así que el primero al que le
// pasara se quedaba fuera con un `ERR_TOO_MANY_REDIRECTS` mudo sobre la causa.

/**
 * Refresca la sesión en cada petición y protege las rutas privadas.
 *
 * Sin esto, el token expira y el usuario queda con una sesión que el navegador
 * cree válida y la base no. Además es donde se hace cumplir que no haya acceso
 * anónimo: este producto no tiene superficie pública.
 */
export async function actualizarSesion(request: NextRequest) {
  // Se arma una sola vez y se reutiliza en cada `NextResponse.next({ request })`
  // de abajo (el inicial y el que reconstruye `setAll` al refrescar cookies) —
  // si cada uno creara su propio `Headers`, el segundo pisaría el primero.
  const requestHeaders = new Headers(request.headers);
  const proyectoDeLaUrl = request.nextUrl.pathname.match(RUTA_PROYECTO)?.[1];
  if (proyectoDeLaUrl) {
    requestHeaders.set("x-proyecto-id-actual", proyectoDeLaUrl);
  } else {
    // 🚨 Encontrado en code review independiente, 2-sep-2026: `new
    // Headers(request.headers)` clona TAMBIÉN lo que haya mandado el
    // cliente. Si la URL no trae un proyecto (`/proyectos`, `/equipo`,
    // `/catalogos`) y no se borra aquí, un `x-proyecto-id-actual` forjado a
    // mano (curl, devtools) sobrevive intacto hasta el layout. El layout
    // solo acepta un id dentro de `proyectosVisibles(alcance)`, así que esto
    // nunca cruza organizaciones — pero sí podía hacer que el encabezado y
    // la barra lateral en esas páginas mostraran otro proyecto del propio
    // alcance del usuario sin que ninguna navegación real lo pidiera. Se
    // borra explícitamente para no confiar en un header que el cliente
    // controla fuera de las rutas donde este middleware mismo lo calcula.
    requestHeaders.delete("x-proyecto-id-actual");
  }

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request: { headers: requestHeaders } });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // getUser() valida contra el servidor de auth. getSession() solo lee la
  // cookie y se puede falsificar; no sirve para decidir acceso.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const ruta = request.nextUrl.pathname;
  const esPublica = PUBLICAS.some((p) => ruta.startsWith(p));

  if (!user && !esPublica) {
    // 🚨 `siguiente` lleva la ruta **con su query string**, y no solo el
    // pathname como hasta el 11-ago-2026.
    //
    // Sin esto, quien recibía una liga y no tenía sesión aterrizaba después del
    // login en la página pelada: los filtros y el renglón abierto se perdían en
    // el camino. Eso vaciaba justo la promesa del task 008 —*"un renglón se
    // comparte por liga, que es la mitad del valor de auditoría"*—, y de la
    // forma más difícil de notar, porque la página cargaba bien.
    //
    // Se limpia el query del `/login` antes de escribir `siguiente`: los
    // parámetros son del destino, no del formulario de acceso, y dejarlos ahí
    // los duplicaba en la barra de direcciones.
    const destino = `${ruta}${request.nextUrl.search}`;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("siguiente", destino);
    return NextResponse.redirect(url);
  }

  // Con sesión, `/login` y `/recuperar` ya no tienen sentido — salvo cuando el
  // usuario está justo en el camino de ponerse una contraseña nueva.
  if (user && (ruta === "/login" || ruta === "/recuperar")) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return response;
}
