import "server-only";

import { randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/lib/db";
import { telegramConsultasInCanonico, telegramVinculacionesInCanonico } from "@/lib/db/schema";

/**
 * Lectura/escritura de `canonico.telegram_vinculaciones` y
 * `canonico.telegram_consultas` — task 037 (migración 035).
 *
 * `clienteCrudo: false` en `eslint.config.mjs`, no `alcancePorId: false`:
 * este archivo nunca resuelve un `Alcance` (eso lo hace quien llama —el
 * Server Action con `requiereSesion()`, el webhook con
 * `alcanceDeUsuarioId()`), solo lee/escribe estas dos tablas directamente.
 * Ninguna de las dos es `TablaAcotable` de `lib/db/alcance.ts`: no tienen
 * `proyectoId` en el sentido de esa frontera (`telegram_vinculaciones` no
 * tiene ninguno; `telegram_consultas.proyecto_id` es un dato que se guarda,
 * no un filtro que aplicar) — mismo motivo que `lib/queries/tenancy.ts` y
 * `lib/queries/catalogos.ts` para `canonico.usuarios`/`terceros`.
 */

export type VinculacionTelegram = {
  id: string;
  usuarioId: string;
  chatId: number | null;
  proyectoActivoId: string | null;
  vinculadoEn: string | null;
};

const MINUTOS_DE_VIDA_DEL_TOKEN = 10;

/** Token de un solo uso para `/start` — Decisión 2 de `capa_de_inteligencia.md`. */
function generarToken(): string {
  return randomBytes(24).toString("base64url");
}

/** El estado de vinculación del usuario en sesión, para pintar el bloque de UI. */
export async function vinculacionDeUsuario(
  usuarioId: string,
): Promise<VinculacionTelegram | null> {
  const [fila] = await db
    .select({
      id: telegramVinculacionesInCanonico.id,
      usuarioId: telegramVinculacionesInCanonico.usuarioId,
      chatId: telegramVinculacionesInCanonico.chatId,
      proyectoActivoId: telegramVinculacionesInCanonico.proyectoActivoId,
      vinculadoEn: telegramVinculacionesInCanonico.vinculadoEn,
    })
    .from(telegramVinculacionesInCanonico)
    .where(eq(telegramVinculacionesInCanonico.usuarioId, usuarioId));

  return fila ?? null;
}

/**
 * Genera (o reemplaza) el token de vinculación para este usuario, con el
 * proyecto que quedará activo en cuanto complete `/start`. `onConflictDoUpdate`
 * porque `usuario_id` es único: pedir un token dos veces reemplaza el
 * anterior en vez de acumular filas — mismo criterio que documenta la
 * migración.
 */
export async function generarTokenDeVinculacion(
  usuarioId: string,
  proyectoDestinoId: string,
): Promise<string> {
  const token = generarToken();
  const expira = new Date(Date.now() + MINUTOS_DE_VIDA_DEL_TOKEN * 60_000).toISOString();

  await db
    .insert(telegramVinculacionesInCanonico)
    .values({ usuarioId, proyectoActivoId: proyectoDestinoId, token, tokenExpiraEn: expira })
    .onConflictDoUpdate({
      target: telegramVinculacionesInCanonico.usuarioId,
      set: { proyectoActivoId: proyectoDestinoId, token, tokenExpiraEn: expira },
    });

  return token;
}

/**
 * `/start <token>` — completa la vinculación si el token es válido y no
 * expiró. Atómico en una sola sentencia: el `where` exige `token_expira_en`
 * en el futuro, así que un token vencido no completa nada aunque alguien lo
 * reenvíe.
 *
 * Devuelve a qué usuario y proyecto quedó ligado el chat, o `null` si el
 * token no existe o ya venció — el webhook decide qué decirle a Telegram.
 */
export async function completarVinculacion(
  token: string,
  chatId: number,
): Promise<{ usuarioId: string; proyectoActivoId: string | null } | null> {
  const [fila] = await db
    .update(telegramVinculacionesInCanonico)
    .set({ chatId, token: null, tokenExpiraEn: null, vinculadoEn: new Date().toISOString() })
    .where(
      and(
        eq(telegramVinculacionesInCanonico.token, token),
        gt(telegramVinculacionesInCanonico.tokenExpiraEn, new Date().toISOString()),
      ),
    )
    .returning({
      usuarioId: telegramVinculacionesInCanonico.usuarioId,
      proyectoActivoId: telegramVinculacionesInCanonico.proyectoActivoId,
    });

  return fila ?? null;
}

/** Resuelve identidad a partir del `chat_id` — lo primero que hace el webhook con cada mensaje. */
export async function vinculacionDeChatId(chatId: number): Promise<VinculacionTelegram | null> {
  const [fila] = await db
    .select({
      id: telegramVinculacionesInCanonico.id,
      usuarioId: telegramVinculacionesInCanonico.usuarioId,
      chatId: telegramVinculacionesInCanonico.chatId,
      proyectoActivoId: telegramVinculacionesInCanonico.proyectoActivoId,
      vinculadoEn: telegramVinculacionesInCanonico.vinculadoEn,
    })
    .from(telegramVinculacionesInCanonico)
    .where(eq(telegramVinculacionesInCanonico.chatId, chatId));

  return fila ?? null;
}

/**
 * Cambia el proyecto activo de un usuario YA vinculado — el botón "Activar
 * aquí" de la página de otro proyecto. Nunca pasa por Telegram: es un
 * `update` directo, porque el `chat_id` ya existe.
 */
export async function activarProyectoEnTelegram(
  usuarioId: string,
  proyectoId: string,
): Promise<void> {
  await db
    .update(telegramVinculacionesInCanonico)
    .set({ proyectoActivoId: proyectoId })
    .where(eq(telegramVinculacionesInCanonico.usuarioId, usuarioId));
}

/**
 * Revoca la vinculación — pero es un `update`, no un `delete`.
 *
 * 🚨 Borrar la fila arrastraría en cascada su historial en
 * `telegram_consultas` (`on delete cascade` en la migración), y esa
 * bitácora existe justo para el caso "el chat se comprometió y hay que
 * saber qué alcanzó a ver" — perderla al revocar sería borrar la evidencia
 * en el momento en que más importa. Limpiar `chat_id`/`proyecto_activo_id`
 * deja el historial intacto y la fila lista para una vinculación nueva
 * (el `unique(chat_id)` no estorba: `null` no colisiona con `null`).
 */
export async function revocarVinculacionTelegram(usuarioId: string): Promise<void> {
  await db
    .update(telegramVinculacionesInCanonico)
    .set({
      chatId: null,
      proyectoActivoId: null,
      token: null,
      tokenExpiraEn: null,
      vinculadoEn: null,
    })
    .where(eq(telegramVinculacionesInCanonico.usuarioId, usuarioId));
}

/**
 * Registra una pregunta antes de responderla — Decisión 2 de
 * `capa_de_inteligencia.md`: el registro es la condición para responder, no
 * un efecto secundario opcional. No guarda la respuesta del modelo (ver el
 * comentario de la migración 035).
 */
export async function registrarConsultaTelegram(
  vinculacionId: string,
  proyectoId: string,
  pregunta: string,
  herramientas: readonly string[],
): Promise<void> {
  await db.insert(telegramConsultasInCanonico).values({
    vinculacionId,
    proyectoId,
    pregunta,
    herramientas: [...herramientas],
  });
}

/** Sin `chat_id`: nunca se completó `/start`. Distingue "sin token" de "vinculado". */
export function estaVinculado(vinculacion: VinculacionTelegram | null): boolean {
  return vinculacion !== null && vinculacion.chatId !== null;
}
