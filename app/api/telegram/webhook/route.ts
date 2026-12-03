import { NextResponse } from "next/server";
import { responderAlAsistente } from "@/lib/asistente/agente";
import { alcanceDeUsuarioId } from "@/lib/db/alcance";
import { secretosCoinciden } from "@/lib/ingesta/secreto";
import {
  completarVinculacion,
  registrarConsultaTelegram,
  vinculacionDeChatId,
} from "@/lib/queries/telegram";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { enviarMensajeTelegram } from "@/lib/telegram-bot-api";

/**
 * Webhook de Telegram — task 037, Fase 3. Telegram es transporte, no una
 * segunda implementación (`capa_de_inteligencia.md`, Decisión 2): mismo
 * `Alcance`, mismo `responderAlAsistente()` que ya usa la web
 * (`app/api/asistente/route.ts` para streaming, `lib/probar-asistente.ts`
 * para el script) — cero lógica nueva de orquestación aquí.
 *
 * No es pública ni acepta sesión de usuario: la dispara Telegram
 * servidor-a-servidor, autenticada por `X-Telegram-Bot-Api-Secret-Token`
 * contra `TELEGRAM_WEBHOOK_SECRET` (mismo patrón de secreto compartido que
 * `app/api/ingesta/procesar/route.ts` con `INGESTA_SECRETO_INTERNO`) — sin
 * cookies de sesión, `middleware.ts` excluye esta ruta.
 *
 * 🚨 Todas las respuestas a un `message` procesado son `200`, incluso las que
 * describen un error al usuario del bot: un `5xx` hace que Telegram
 * reintente el mismo update, y con un LLM de por medio eso puede significar
 * cobrar la misma pregunta dos veces. Los únicos códigos distintos de `200`
 * son el `401`/`500` del paso de autenticación — esos sí son errores de
 * configuración, no de procesamiento de un mensaje.
 */

type TelegramUpdate = {
  message?: {
    text?: string;
    chat?: {
      id?: number;
      type?: string;
    };
  };
};

export async function POST(request: Request): Promise<Response> {
  const secretoEsperado = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secretoEsperado) {
    console.error("[telegram:webhook] TELEGRAM_WEBHOOK_SECRET no está configurado.");
    return NextResponse.json({ error: "No configurado." }, { status: 500 });
  }

  const secretoRecibido = request.headers.get("x-telegram-bot-api-secret-token");
  if (!secretoRecibido || !secretosCoinciden(secretoRecibido, secretoEsperado)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  try {
    const cuerpo: unknown = await request.json().catch(() => null);
    const update = cuerpo && typeof cuerpo === "object" ? (cuerpo as TelegramUpdate) : null;
    const mensaje = update?.message;

    // Update de un tipo que no manejamos (edición, callback query, etc.) o
    // sin texto (foto, sticker, ...): 200 sin hacer nada — Telegram reintenta
    // si no le devolvemos 200, y no queremos una tormenta de reintentos por
    // un tipo de update que no procesamos.
    if (
      !mensaje ||
      typeof mensaje.text !== "string" ||
      !mensaje.chat ||
      typeof mensaje.chat.id !== "number" ||
      typeof mensaje.chat.type !== "string"
    ) {
      return NextResponse.json({ ok: true });
    }

    const chatId = mensaje.chat.id;
    const texto = mensaje.text;

    // Solo chats privados, nunca grupos — un grupo tiene miembros que nadie
    // dio de alta en `canonico.usuarios`.
    if (mensaje.chat.type !== "private") {
      await enviarMensajeTelegram(
        chatId,
        "Este asistente solo funciona en chats privados, uno a uno.",
      );
      return NextResponse.json({ ok: true });
    }

    if (texto.startsWith("/start")) {
      // Telegram manda el deep-link como "/start TOKEN", separados por un
      // espacio.
      const token = texto.slice("/start".length).trim();

      if (token.length === 0) {
        await enviarMensajeTelegram(
          chatId,
          "Este enlace no trae información de vinculación. Genera uno nuevo desde la app.",
        );
        return NextResponse.json({ ok: true });
      }

      const vinculacion = await completarVinculacion(token, chatId);
      if (!vinculacion) {
        await enviarMensajeTelegram(
          chatId,
          "Ese enlace ya no es válido — probablemente expiró (10 minutos). Genera uno nuevo desde la app.",
        );
        return NextResponse.json({ ok: true });
      }

      if (vinculacion.proyectoActivoId === null) {
        // Caso raro: el usuario no alcanzaba ningún proyecto al generar el
        // token. La vinculación sí quedó completa (chat_id ya guardado).
        await enviarMensajeTelegram(
          chatId,
          "Vinculado, pero no tienes ningún proyecto asignado todavía.",
        );
        return NextResponse.json({ ok: true });
      }

      const alcance = await alcanceDeUsuarioId(vinculacion.usuarioId);
      if (!alcance) {
        // Usuario u organización desactivados justo en este instante — la
        // vinculación ya se completó, solo no podemos anunciar el nombre
        // del proyecto.
        await enviarMensajeTelegram(chatId, "Vinculado.");
        return NextResponse.json({ ok: true });
      }

      const proyectos = await proyectosVisibles(alcance);
      const proyecto = proyectos.find((p) => p.id === vinculacion.proyectoActivoId);
      await enviarMensajeTelegram(
        chatId,
        proyecto
          ? `Vinculado. Voy a responder sobre ${proyecto.nombre}.`
          : "Vinculado, pero no tienes ningún proyecto asignado todavía.",
      );
      return NextResponse.json({ ok: true });
    }

    // Cualquier otro texto = pregunta al asistente.
    const vinculacion = await vinculacionDeChatId(chatId);
    if (!vinculacion || !vinculacion.proyectoActivoId) {
      await enviarMensajeTelegram(
        chatId,
        "Tu Telegram no está vinculado a ningún proyecto. Entra a la app, a la sección del asistente de un proyecto, y dale 'Vincular Telegram'.",
      );
      return NextResponse.json({ ok: true });
    }

    const alcance = await alcanceDeUsuarioId(vinculacion.usuarioId);
    if (!alcance) {
      // Cubre usuario desactivado y organización desactivada — gratis por
      // cómo funciona `alcanceDeUsuarioId()`, sin lógica extra aquí. Es
      // justo lo que apaga el bot automáticamente al revocar acceso.
      await enviarMensajeTelegram(chatId, "No tienes acceso en este momento.");
      return NextResponse.json({ ok: true });
    }

    // 🚨 La frontera real de este endpoint: el acceso a `proyectoActivoId`
    // se pudo revocar DESPUÉS de vincular Telegram.
    if (!alcance.proyectoIds.includes(vinculacion.proyectoActivoId)) {
      await enviarMensajeTelegram(
        chatId,
        "Ya no tienes acceso a ese proyecto. Actívalo de nuevo desde uno que sí alcances.",
      );
      return NextResponse.json({ ok: true });
    }

    // Un solo mensaje, sin historial de conversación previa — decisión de
    // alcance a propósito, no un olvido: Telegram en este MVP no tiene
    // memoria entre preguntas, cada mensaje es su propio turno (task 037 §2).
    const respuesta = await responderAlAsistente(alcance, vinculacion.proyectoActivoId, [
      { rol: "user", texto },
    ]);

    // El registro es la condición para responder, no un efecto secundario
    // opcional — Decisión 2 de `capa_de_inteligencia.md`. Si falla, no se
    // manda la respuesta con la cifra.
    try {
      await registrarConsultaTelegram(
        vinculacion.id,
        vinculacion.proyectoActivoId,
        texto,
        respuesta.herramientasUsadas,
      );
    } catch (error) {
      console.error(
        "[telegram:webhook] no se pudo registrar la consulta:",
        error instanceof Error ? error.message : error,
      );
      await enviarMensajeTelegram(
        chatId,
        "No pude registrar tu consulta, intenta de nuevo en un momento.",
      );
      return NextResponse.json({ ok: true });
    }

    await enviarMensajeTelegram(chatId, respuesta.texto);
    return NextResponse.json({ ok: true });
  } catch (error) {
    // Nunca dejar que el error llegue con detalle al usuario — mismo
    // criterio que `app/api/asistente/route.ts` — y responder 200 igual.
    console.error(
      "[telegram:webhook] falla al procesar el update:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: true });
  }
}
