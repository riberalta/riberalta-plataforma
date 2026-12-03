"use server";

import { revalidatePath } from "next/cache";
import {
  asignarProyectoAUsuario,
  cambiarActivoDeUsuario,
  crearUsuarioDeOrganizacion,
  revocarProyectoDeUsuario,
} from "@/lib/queries/tenancy";
import { puedeAdministrar } from "@/lib/permisos";
import { crearClienteServicio } from "@/lib/supabase/servicio";
import { esUuid, todosUuid } from "@/lib/ids";
import { requiereSesion } from "@/lib/usuario";

/**
 * Equipo — task 013 Fase 2. Invitar, revocar y (des)activar usuarios de la
 * organización.
 *
 * ---------------------------------------------------------------------------
 * El candado, y por qué no es `exigirRolQueEscribe()`
 * ---------------------------------------------------------------------------
 * `canonico.usuarios` y `canonico.proyecto_acceso` no son `TablaAcotable`
 * (task 013 §2 Decisión 2/4), así que ninguna de las seis puertas de
 * `lib/db/alcance.ts` las protege por dentro. Cada acción de este archivo
 * verifica `puedeAdministrar(alcance.rolOrganizacion)` **a mano, antes de
 * escribir** — no `exigirRolQueEscribe()`, que deja pasar a un `editor` y
 * está pensado para las tablas de proyecto, no para administración de
 * tenant. Mismo argumento que documentan `insertarEn()`/`actualizarEn()`: el
 * candado va dentro de la acción, porque una Server Action se puede invocar
 * sin pasar por el botón que la ofrece.
 *
 * El acotamiento por organización/proyecto en sí vive en
 * `lib/queries/tenancy.ts` — este archivo solo decide "puede este rol pedir
 * esto", no "a qué inquilino pertenece esto".
 */

export type ResultadoEquipo =
  | { ok: true }
  | { ok: false; mensaje: string };

function fallo(contexto: string, error: unknown): ResultadoEquipo {
  console.error(`[equipo] ${contexto}`, error);
  return {
    ok: false,
    mensaje: "No se pudo completar. Vuelve a intentarlo; si sigue, avísanos.",
  };
}

function comoTexto(valor: FormDataEntryValue | null): string {
  return typeof valor === "string" ? valor.trim() : "";
}

const ROLES_OFRECIDOS = new Set(["admin", "editor"]);

/**
 * Invita a un correo con uno de los dos roles ofrecibles — Decisión 6 del
 * task 013, resuelta por Alex el 2-sep-2026: `admin` o `editor` ("usuario"
 * en la pantalla). `owner`/`viewer`/`agente` nunca llegan aquí.
 *
 * `service_role` se instancia **después** de verificar el rol, no antes —
 * mismo orden que documenta la Decisión 1 del task: la llave que evita RLS
 * por completo no se toca hasta que el candado de arriba ya dijo que sí.
 */
export async function invitarUsuario(
  _previo: ResultadoEquipo | null,
  formData: FormData,
): Promise<ResultadoEquipo> {
  const { alcance } = await requiereSesion();

  if (!puedeAdministrar(alcance.rolOrganizacion)) {
    return { ok: false, mensaje: "Tu rol no puede invitar usuarios." };
  }

  const email = comoTexto(formData.get("email")).toLowerCase();
  const nombre = comoTexto(formData.get("nombre"));
  const rol = comoTexto(formData.get("rol"));

  if (!email || !email.includes("@")) {
    return { ok: false, mensaje: "Ese correo no es válido." };
  }
  if (!nombre) {
    return { ok: false, mensaje: "Falta el nombre." };
  }
  if (!ROLES_OFRECIDOS.has(rol)) {
    return { ok: false, mensaje: "Ese rol no es uno de los que se ofrecen." };
  }

  try {
    const servicio = await crearClienteServicio();
    const { data, error } = await servicio.auth.admin.inviteUserByEmail(email);

    if (error || !data.user) {
      // Supabase Auth ya dice si el correo existe — no hace falta adivinar.
      const yaExiste = /already been registered|already exists/i.test(
        error?.message ?? "",
      );
      return {
        ok: false,
        mensaje: yaExiste
          ? "Ese correo ya tiene una cuenta."
          : "No se pudo enviar la invitación.",
      };
    }

    await crearUsuarioDeOrganizacion(alcance, {
      id: data.user.id,
      nombre,
      email,
      rol: rol as "admin" | "editor",
    });
  } catch (error) {
    return fallo("invitarUsuario", error);
  }

  revalidatePath("/organizacion/equipo");
  return { ok: true };
}

/**
 * Reenvía la invitación a quien no la haya usado. No vuelve a tocar
 * `canonico.usuarios` — la fila ya existe desde `invitarUsuario()`, esto solo
 * reintenta el correo de Supabase Auth.
 */
export async function reenviarInvitacion(
  _previo: ResultadoEquipo | null,
  formData: FormData,
): Promise<ResultadoEquipo> {
  const { alcance } = await requiereSesion();

  if (!puedeAdministrar(alcance.rolOrganizacion)) {
    return { ok: false, mensaje: "Tu rol no puede reenviar invitaciones." };
  }

  const email = comoTexto(formData.get("email")).toLowerCase();
  if (!email) return { ok: false, mensaje: "Falta el correo." };

  try {
    const servicio = await crearClienteServicio();
    const { error } = await servicio.auth.admin.inviteUserByEmail(email);
    if (error) return { ok: false, mensaje: "No se pudo reenviar la invitación." };
  } catch (error) {
    return fallo("reenviarInvitacion", error);
  }

  return { ok: true };
}

/** Desactiva o reactiva un usuario, sin borrarlo — los hechos que cargó conservan la referencia. */
export async function cambiarEstatusUsuario(
  _previo: ResultadoEquipo | null,
  formData: FormData,
): Promise<ResultadoEquipo> {
  const { alcance } = await requiereSesion();

  if (!puedeAdministrar(alcance.rolOrganizacion)) {
    return { ok: false, mensaje: "Tu rol no puede cambiar el estatus de un usuario." };
  }

  const usuarioId = comoTexto(formData.get("usuarioId"));
  const activo = comoTexto(formData.get("activo")) === "true";

  if (!esUuid(usuarioId)) {
    return { ok: false, mensaje: "Ese usuario no es válido." };
  }
  if (usuarioId === alcance.usuarioId && !activo) {
    return { ok: false, mensaje: "No puedes desactivar tu propia cuenta." };
  }

  try {
    const filas = await cambiarActivoDeUsuario(alcance, usuarioId, activo);
    if (filas.length === 0) {
      return { ok: false, mensaje: "Ese usuario no es de tu organización." };
    }
  } catch (error) {
    return fallo("cambiarEstatusUsuario", error);
  }

  revalidatePath("/organizacion/equipo");
  return { ok: true };
}

/** Asigna uno o revoca uno — un solo proyecto por envío, para que el resultado del formulario sea inequívoco. */
export async function asignarProyecto(
  _previo: ResultadoEquipo | null,
  formData: FormData,
): Promise<ResultadoEquipo> {
  const { alcance } = await requiereSesion();

  if (!puedeAdministrar(alcance.rolOrganizacion)) {
    return { ok: false, mensaje: "Tu rol no puede asignar proyectos." };
  }

  const usuarioId = comoTexto(formData.get("usuarioId"));
  const proyectoId = comoTexto(formData.get("proyectoId"));

  if (!todosUuid(usuarioId, proyectoId)) {
    return { ok: false, mensaje: "Usuario o proyecto inválido." };
  }

  try {
    await asignarProyectoAUsuario(alcance, usuarioId, proyectoId);
  } catch (error) {
    return fallo("asignarProyecto", error);
  }

  revalidatePath("/organizacion/equipo");
  return { ok: true };
}

export async function revocarProyecto(
  _previo: ResultadoEquipo | null,
  formData: FormData,
): Promise<ResultadoEquipo> {
  const { alcance } = await requiereSesion();

  if (!puedeAdministrar(alcance.rolOrganizacion)) {
    return { ok: false, mensaje: "Tu rol no puede revocar proyectos." };
  }

  const usuarioId = comoTexto(formData.get("usuarioId"));
  const proyectoId = comoTexto(formData.get("proyectoId"));

  if (!todosUuid(usuarioId, proyectoId)) {
    return { ok: false, mensaje: "Usuario o proyecto inválido." };
  }

  try {
    await revocarProyectoDeUsuario(alcance, usuarioId, proyectoId);
  } catch (error) {
    return fallo("revocarProyecto", error);
  }

  revalidatePath("/organizacion/equipo");
  return { ok: true };
}
