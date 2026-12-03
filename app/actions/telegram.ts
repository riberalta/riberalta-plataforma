"use server";

import { revalidatePath } from "next/cache";
import {
  activarProyectoEnTelegram,
  generarTokenDeVinculacion,
  revocarVinculacionTelegram,
  vinculacionDeUsuario,
} from "@/lib/queries/telegram";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { esUuid } from "@/lib/ids";
import { requiereSesion } from "@/lib/usuario";

/**
 * Vinculación del asistente con Telegram — task 037 Fase 2. Mismo patrón que
 * el resto de las Server Actions del proyecto (`app/actions/equipo.ts` es la
 * plantilla más cercana, mismo tipo de candado: una tabla que no es
 * `TablaAcotable` y se acota a mano).
 *
 * `requiereSesion()` primero, nunca `alcanceDeUsuarioId()` directo — eso es
 * solo del webhook, que no tiene sesión HTTP (mismo caso que
 * `lib/probar-asistente.ts`). Y el `proyectoId` que llega del cliente
 * **siempre** se confirma contra `proyectosVisibles(alcance)` antes de
 * tocar la vinculación: `canonico.telegram_vinculaciones` no pasa por las
 * seis puertas de `lib/db/alcance.ts` (no es `TablaAcotable`, ver
 * `lib/queries/telegram.ts`), así que sin esta verificación un usuario
 * podría vincular o activar un proyecto que no alcanza con solo adivinar su
 * id.
 */

const NOMBRE_DE_USUARIO_DEL_BOT = "RoberaltaAIBot";

export type ResultadoTelegram =
  | { ok: true }
  | { ok: false; mensaje: string };

function fallo(contexto: string, error: unknown): ResultadoTelegram {
  console.error(`[telegram] ${contexto}`, error);
  return {
    ok: false,
    mensaje: "No se pudo completar. Vuelve a intentarlo; si sigue, avísanos.",
  };
}

function comoTexto(valor: FormDataEntryValue | null): string {
  return typeof valor === "string" ? valor.trim() : "";
}

/**
 * Genera el token de un solo uso y arma el deep-link de `@RoberaltaAIBot`.
 * No usa `FormaAccion`: esa forma solo expone el mensaje de error del
 * `useActionState`, y aquí el caso de éxito necesita devolver el link mismo
 * para pintarlo — por eso no comparte la forma `ResultadoTelegram` de las
 * otras dos acciones (necesita el campo `deepLink` además de `ok`).
 */
export async function iniciarVinculacionTelegram(
  proyectoId: string,
): Promise<{ ok: boolean; mensaje?: string; deepLink?: string }> {
  const { alcance } = await requiereSesion();

  const proyectos = await proyectosVisibles(alcance);
  if (!proyectos.some((p) => p.id === proyectoId)) {
    return { ok: false, mensaje: "Proyecto no encontrado." };
  }

  try {
    const token = await generarTokenDeVinculacion(alcance.usuarioId, proyectoId);
    return {
      ok: true,
      deepLink: `https://t.me/${NOMBRE_DE_USUARIO_DEL_BOT}?start=${token}`,
    };
  } catch (error: unknown) {
    console.error("[telegram] iniciarVinculacionTelegram", error);
    return {
      ok: false,
      mensaje: "No se pudo generar el link. Vuelve a intentarlo; si sigue, avísanos.",
    };
  }
}

/**
 * "Activar aquí" — el usuario ya tiene `chat_id`, solo cambia el proyecto
 * activo. Nunca pasa por Telegram (ver `activarProyectoEnTelegram()`).
 *
 * Revalida también la página del proyecto que dejaba de estar activo, no
 * solo la de destino: su bloque de vinculación pasa de "activo aquí" a
 * "vinculado a otro proyecto" en el mismo instante, sin que Alex tenga que
 * refrescar dos veces para verlo consistente en las dos pestañas.
 */
export async function activarProyecto(
  _previo: ResultadoTelegram | null,
  formData: FormData,
): Promise<ResultadoTelegram> {
  const { alcance } = await requiereSesion();

  const proyectoId = comoTexto(formData.get("proyectoId"));
  if (!esUuid(proyectoId)) {
    return { ok: false, mensaje: "Ese proyecto no es válido." };
  }

  const proyectos = await proyectosVisibles(alcance);
  if (!proyectos.some((p) => p.id === proyectoId)) {
    return { ok: false, mensaje: "Proyecto no encontrado." };
  }

  try {
    const anterior = await vinculacionDeUsuario(alcance.usuarioId);
    await activarProyectoEnTelegram(alcance.usuarioId, proyectoId);

    revalidatePath(`/proyectos/${proyectoId}/asistente`);
    if (anterior?.proyectoActivoId && anterior.proyectoActivoId !== proyectoId) {
      revalidatePath(`/proyectos/${anterior.proyectoActivoId}/asistente`);
    }
  } catch (error: unknown) {
    return fallo("activarProyecto", error);
  }

  return { ok: true };
}

/**
 * Desvincular — limpia `chat_id`/`proyecto_activo_id`/token, conserva la
 * bitácora (ver el comentario de `revocarVinculacionTelegram()`).
 */
export async function desvincularTelegram(
  _previo: ResultadoTelegram | null,
  _formData: FormData,
): Promise<ResultadoTelegram> {
  const { alcance } = await requiereSesion();

  try {
    const anterior = await vinculacionDeUsuario(alcance.usuarioId);
    await revocarVinculacionTelegram(alcance.usuarioId);

    if (anterior?.proyectoActivoId) {
      revalidatePath(`/proyectos/${anterior.proyectoActivoId}/asistente`);
    }
  } catch (error: unknown) {
    return fallo("desvincularTelegram", error);
  }

  return { ok: true };
}
