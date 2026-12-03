import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { crearClienteServidor } from "@/lib/supabase/server";
import { rutaInternaSegura } from "@/lib/redireccion";

/**
 * Convierte el enlace de acceso en una sesión.
 *
 * Acepta las dos formas en que Supabase entrega un enlace de correo:
 *
 * - `?code=` — flujo PKCE. Es lo que llega cuando la sesión arrancó desde
 *   `/login`, porque `signInWithOtp` dejó el verificador en una cookie.
 * - `?token_hash=&type=` — el enlace ya verificado. Es lo que hay que usar
 *   cuando no existe verificador: enlaces generados con `admin/generate_link`
 *   para pruebas, y plantillas de correo que no usan PKCE.
 *
 * El flujo *implicit* (`#access_token=`) no se puede atender aquí: el
 * fragmento nunca viaja al servidor. Por eso `admin/generate_link` se consume
 * con `token_hash`, tomando el campo `hashed_token` de su respuesta.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const tipo = searchParams.get("type") as EmailOtpType | null;
  // `siguiente` viene de la URL, o sea del atacante si él manda el enlace, y se
  // usa para redirigir. La comprobación —y el porqué de cada regla— vive en
  // `lib/redireccion.ts`, compartida con el formulario de acceso: tenerla dos
  // veces fue exactamente cómo este flujo quedó protegido y el otro no.
  const siguiente = rutaInternaSegura(searchParams.get("siguiente"));

  if (code || (tokenHash && tipo)) {
    const supabase = await crearClienteServidor();
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ type: tipo!, token_hash: tokenHash! });
    if (!error) return NextResponse.redirect(`${origin}${siguiente}`);
  }

  return NextResponse.redirect(`${origin}/login?error=enlace_invalido`);
}
