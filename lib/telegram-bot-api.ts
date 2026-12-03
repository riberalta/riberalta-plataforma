/**
 * Cliente mínimo de la Bot API de Telegram — task 037, Fase 3.
 *
 * Un solo endpoint (`sendMessage`), así que un `fetch` directo basta: no vale
 * la pena una dependencia nueva para eso. `TELEGRAM_BOT_TOKEN` es una
 * variable de entorno ya configurada (Vercel + `.env.local`), nunca en git —
 * mismo trato que `OPENROUTER_API_KEY`.
 */

/** Límite real de Telegram para `sendMessage.text`. */
const LIMITE_DE_TELEGRAM = 4096;

/**
 * MVP: nunca se parte un mensaje largo en varios — eso es trabajo aparte
 * (streaming de Telegram vía `editMessageText`, ver task doc §2). Aquí solo
 * se trunca: 4093 caracteres + "…" = 4094, bajo el límite de 4096.
 */
const LARGO_TRUNCADO = 4093;

/**
 * Manda un mensaje de texto a un chat. Nunca lanza: quien llama (el webhook)
 * ya le respondió `200` a Telegram antes de intentar esto, y una falla de
 * red o de la API de Telegram no tiene nada más que hacer aquí salvo
 * quedar registrada.
 */
export async function enviarMensajeTelegram(chatId: number, texto: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.error("[telegram-bot-api] TELEGRAM_BOT_TOKEN no está configurado.");
    return;
  }

  const textoAEnviar =
    texto.length > LIMITE_DE_TELEGRAM ? `${texto.slice(0, LARGO_TRUNCADO)}…` : texto;

  try {
    const respuesta = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: textoAEnviar }),
    });

    if (!respuesta.ok) {
      const cuerpo = await respuesta.text().catch(() => "");
      console.error(
        `[telegram-bot-api] sendMessage falló: ${respuesta.status} ${cuerpo}`,
      );
    }
  } catch (error) {
    console.error(
      "[telegram-bot-api] sendMessage falló:",
      error instanceof Error ? error.message : error,
    );
  }
}
