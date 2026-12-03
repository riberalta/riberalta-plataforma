"use server";

import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { rutaInternaSegura } from "@/lib/redireccion";

/**
 * Acceso con correo y contraseña.
 *
 * Sustituye al enlace mágico el 7-ago-2026. El motivo es operativo, no de
 * seguridad: el enlace hacía que **cada inicio de sesión** dependiera de que
 * un correo llegara, y el servicio integrado de Supabase permite muy pocos
 * envíos por hora. Con contraseña, el correo solo hace falta para recuperarla.
 *
 * Sigue sin haber registro abierto: las cuentas las crea la dirección.
 */

/** Mínimo de Supabase por omisión. Se declara aquí para poder avisar antes. */
const LARGO_MINIMO = 6;

type Estado = { error?: string; enviado?: boolean };

function normalizar(valor: FormDataEntryValue | null): string {
  // `toLowerCase` además de `trim`: Supabase guarda los correos en minúsculas y
  // los teclados de iOS y macOS capitalizan la primera letra por omisión.
  return String(valor ?? "").trim().toLowerCase();
}

export async function iniciarSesion(
  _estadoPrevio: Estado,
  formData: FormData,
): Promise<Estado> {
  const email = normalizar(formData.get("email"));
  const contrasena = String(formData.get("contrasena") ?? "");
  const siguiente = String(formData.get("siguiente") ?? "/");

  if (!email || !contrasena) {
    return { error: "Escribe tu correo y tu contraseña." };
  }

  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: contrasena,
  });

  if (error) {
    // Mensaje único para credencial mala y cuenta inexistente: distinguirlos
    // permitiría averiguar quién tiene cuenta probando correos.
    console.error("Fallo de acceso:", error.status, error.message);
    if (error.status === 429) {
      return { error: "Demasiados intentos. Espera un minuto y vuelve a intentar." };
    }
    return { error: "Correo o contraseña incorrectos." };
  }

  // Fuera del try/catch de arriba a propósito: `redirect` funciona lanzando una
  // excepción de control, y atraparla dejaría al usuario en la pantalla de
  // acceso con la sesión ya iniciada.
  // 🚨 `startsWith("/")` NO alcanzaba: `//evil.mx/phish` la cumple y no es una
  // ruta, es una URL sin protocolo. `new URL("//evil.mx", origen).href` da
  // `https://evil.mx`, así que el usuario escribía su contraseña real en la
  // pantalla real y acababa en el sitio del atacante **después de un acceso
  // exitoso**. Lo levantó el code review del task 008.
  redirect(rutaInternaSegura(siguiente));
}

/**
 * Manda el correo de recuperación.
 *
 * Responde igual exista o no la cuenta: lo contrario convertiría esta pantalla
 * en un detector de quién trabaja aquí.
 */
export async function enviarRecuperacion(
  _estadoPrevio: Estado,
  formData: FormData,
): Promise<Estado> {
  const email = normalizar(formData.get("email"));
  if (!email) return { error: "Escribe tu correo." };

  const supabase = await crearClienteServidor();
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${base}/auth/callback?siguiente=/nueva-contrasena`,
  });

  if (error) {
    console.error("Fallo al enviar recuperación:", error.status, error.message);
    if (error.status === 429) {
      return {
        error:
          "Demasiados intentos seguidos. El servicio de correo permite pocos envíos por hora; espera un minuto.",
      };
    }
  }

  // `enviado` incluso si falló por cuenta inexistente. El error real queda en
  // el log del servidor, no en pantalla.
  return { enviado: true };
}

/** Fija la contraseña nueva. Exige la sesión que dejó el enlace de recuperación. */
export async function cambiarContrasena(
  _estadoPrevio: Estado,
  formData: FormData,
): Promise<Estado> {
  const contrasena = String(formData.get("contrasena") ?? "");
  const confirmacion = String(formData.get("confirmacion") ?? "");

  if (contrasena.length < LARGO_MINIMO) {
    return { error: `La contraseña necesita al menos ${LARGO_MINIMO} caracteres.` };
  }
  if (contrasena !== confirmacion) {
    return { error: "Las dos contraseñas no coinciden." };
  }

  const supabase = await crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Sin sesión no hay a quién cambiarle la contraseña. Pasa si alguien abre
  // esta ruta directo, o si el enlace de recuperación ya expiró.
  if (!user) {
    return {
      error: "El enlace expiró o no es válido. Pide uno nuevo desde «Olvidé mi contraseña».",
    };
  }

  const { error } = await supabase.auth.updateUser({ password: contrasena });
  if (error) {
    console.error("Fallo al cambiar contraseña:", error.status, error.message);
    return { error: "No se pudo cambiar la contraseña. Intenta de nuevo." };
  }

  redirect("/");
}

export async function cerrarSesion(): Promise<void> {
  const supabase = await crearClienteServidor();
  await supabase.auth.signOut();
  redirect("/login");
}
