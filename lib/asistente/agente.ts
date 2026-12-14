// Relativos y con extensión: mismo motivo que `herramientas.ts`, del que
// depende — probable con `node --conditions=react-server
// --experimental-strip-types`, sin el alias `@/`.
import OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionMessageFunctionToolCall,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import type { Alcance } from "../db/alcance.ts";
import { hoyIso } from "../formato.ts";
import { instruccionesVigentes } from "../queries/asistente-instrucciones.ts";
import { catalogoDeHerramientas } from "./herramientas.ts";
import type { EventoDelAsistente } from "./protocolo.ts";
import { cifrasSinRespaldo, respaldoDeLlamadas, respaldoDeTextos, type ResultadoDeHerramienta } from "./verificar-cifras.ts";

/**
 * El loop de tool-calling del asistente — task 024, Fase 1 (loop) y Fase 2
 * (streaming).
 *
 * 🚨 **Actualizado el 6-sep-2026 — proveedor OpenRouter, no Anthropic
 * directo.** El diseño original de `capa_de_inteligencia.md`/task 024 decía
 * "Riberalta provee la cuenta de Anthropic" y este archivo llamaba al SDK
 * nativo de Anthropic (`@anthropic-ai/sdk`, formato `tool_use`/
 * `input_schema`). Alex proveyó en cambio una cuenta de OpenRouter — decisión
 * explícita, confirmada antes de escribir el cambio (no en silencio, ver el
 * addendum en `capa_de_inteligencia.md` y el task 024 §2.1). OpenRouter habla
 * el formato **OpenAI-compatible** (`tools`/`tool_calls`, no `tool_use`), así
 * que este archivo usa el SDK `openai` apuntando a
 * `https://openrouter.ai/api/v1` en vez del SDK de Anthropic. El catálogo de
 * herramientas (`herramientas.ts`) no cambió: sigue siendo neutral al
 * proveedor, este archivo es el único que traduce.
 *
 * Bucle manual, con tope de vueltas — el diseño de `capa_de_inteligencia.md`
 * es explícito en que **el código de la app orquesta el loop**, nunca un
 * agente con loop libre.
 *
 * 🚨 **Fase 2 (7-sep-2026): un solo loop, en streaming, para las dos
 * formas de consumirlo.** `responderAlAsistenteEnFlujo()` emite eventos
 * (`protocolo.ts`) conforme llegan los tokens y conforme se llama cada
 * herramienta; `responderAlAsistente()` —lo que usa `npm run
 * asistente:probar`— es solo esa misma función juntando los eventos al
 * final. No hay dos loops que puedan divergir: lo que verifica el script
 * es exactamente lo que ve la interfaz.
 *
 * 🚨 **Hallazgo real de la verificación de la Fase 1, 6-sep-2026:**
 * una prueba manual con un resultado de herramienta que traía un campo en
 * `null` hizo que el modelo **lo calculara por su cuenta** (restó dos
 * campos que sí traían valor) en vez de decir "no disponible" — exactamente
 * lo que la regla 1 de `CLAUDE.md` prohíbe, y ocurrió con una herramienta de
 * verdad, no por falta de una. El `BLOQUE_FIJO` de abajo lo prohíbe ahora
 * de forma explícita ("nunca hagas una operación aritmética tú mismo"), no
 * solo "no inventes lo que no tienes" — son dos fallas distintas y la
 * primera versión del prompt solo cubría la segunda.
 *
 * 🚨 **Task 038, 7-sep-2026: el bloque fijo ya no es lo único que arma el
 * `system` del mensaje.** `construirSystemPrompt()` le agrega, siempre
 * DESPUÉS, el tono/reglas de negocio que un `owner`/`admin` haya guardado
 * en `canonico.asistente_instrucciones` — nunca antes, nunca en su lugar,
 * para que editar tono no pueda diluir una regla de seguridad ya dicha.
 */

/**
 * Vía OpenRouter, no Anthropic directo — ver la nota de arriba. Q&A sobre
 * datos ya estructurados con 9 herramientas de solo lectura, no razonamiento
 * largo (task 024 §2.1/§4).
 *
 * 12-oct-2026 (task 048), decisión de Alex: DeepSeek V4 Flash, versión fija
 * (no el alias `-latest`, que puede cambiar de modelo sin aviso). Soporta
 * tool-calling en formato OpenAI, que es el que habla este loop. Antes:
 * `anthropic/claude-sonnet-5`. Verificado con `npm run asistente:probar`.
 */
const MODELO_POR_OMISION = "deepseek/deepseek-v4-flash";
/** `ASISTENTE_MODELO` permite probar otro modelo sin tocar código (task 048). */
const MODELO = process.env.ASISTENTE_MODELO?.trim() || MODELO_POR_OMISION;

/** Respuestas de chat, cortas; el tope protege el costo, no la calidad. */
const MAX_TOKENS = 4096;

/**
 * Tope duro de vueltas del loop. Nunca "hasta que termine": un modelo que se
 * queda pidiendo herramientas sin llegar a una respuesta final no debe poder
 * generar costo sin límite — mismo espíritu que el resto del proyecto nunca
 * acepta un loop libre.
 */
const MAXIMO_DE_VUELTAS = 6;

/**
 * 🚨 El bloque fijo de seguridad — task 038. **Nunca se diluye ni se
 * reemplaza**, solo se le agrega algo DESPUÉS (`construirSystemPrompt()`).
 * Cada línea de aquí abajo es la que cerró un hallazgo real (ver el
 * encabezado del archivo): un `owner`/`admin` editando el tono del
 * asistente desde `/organizacion/asistente-instrucciones` no puede diluir
 * "nunca inventes una cifra" porque esa instrucción ya se dijo primero y el
 * modelo la lee antes que cualquier cosa que la organización haya agregado.
 *
 * Exportado (no solo usado aquí dentro) para que la pantalla de
 * transparencia del task 038 (`/proyectos/[id]/asistente`) muestre el texto
 * real, no una paráfrasis que se pueda desalinear del que de verdad recibe
 * el modelo.
 */
export const BLOQUE_FIJO = `Eres el asistente del proyecto dentro de la plataforma Riberalta, para preguntas financieras y operativas sobre UN proyecto inmobiliario.

Reglas, sin excepción:
- Nunca inventes ni calcules una cifra. Toda cifra que menciones tiene que venir literalmente de una herramienta que llamaste en esta conversación.
- Nunca hagas tú mismo una operación aritmética (sumar, restar, multiplicar, dividir, sacar porcentaje) sobre las cifras que te devuelve una herramienta, aunque parezca trivial o el resultado sea obvio. Si necesitas un número que no viene ya calculado en la respuesta de una herramienta, dilo como "no lo tengo calculado" — no lo derives.
- Si un campo de una herramienta llega en null, dilo como "no disponible", exactamente así. NUNCA lo trates como cero y NUNCA lo calcules a partir de otros campos que sí tengan valor, aunque la resta o suma parezca posible.
- Si ninguna herramienta puede responder la pregunta, dilo explícitamente ("no tengo una herramienta para eso") — no improvises una respuesta ni la compongas a partir de lo que sepas en general de bienes raíces.
- No opines ni recomiendes sobre inversiones: si te preguntan si conviene invertir, comprar, vender o si el proyecto es "bueno", di que no das opiniones ni recomendaciones de inversión y ofrece las cifras que sí puedes consultar (ventas, cobranza, presupuesto, egresos, capital). No des una lectura "a favor" o "en contra".
- Cita de qué herramienta salió cada cifra importante (por ejemplo: "según el inventario del proyecto").
- Las cifras de dinero son pesos mexicanos; escríbelas con separador de miles y dos decimales, tal como llegan, sin redondear.
- Responde en español, corto y directo, en texto plano: sin markdown, sin asteriscos, sin encabezados ni tablas — esto es una interfaz de chat que muestra el texto tal cual.`;

/**
 * El bloque fijo, más el tono/reglas de negocio que la organización haya
 * guardado (`canonico.asistente_instrucciones`, task 038) — siempre
 * **después**, nunca antes ni en su lugar. Si la organización no ha
 * guardado nada, es exactamente `BLOQUE_FIJO`: cero cambio de
 * comportamiento respecto a antes del task 038.
 */
function construirSystemPrompt(instruccionesOrganizacion: string | null): string {
  // Task 048: sin la fecha, el modelo leía "programado sin recibido" en meses
  // futuros como cobranza detenida. Va después del bloque fijo y antes de las
  // instrucciones de la organización; la fecha la pone el servidor (hora de
  // México), no el modelo.
  const base = `${BLOQUE_FIJO}\n\n${contextoDeFecha(hoyIso())}`;
  return instruccionesOrganizacion
    ? `${base}\n\nInstrucciones adicionales de esta organización:\n${instruccionesOrganizacion}`
    : base;
}

function contextoDeFecha(hoy: string): string {
  return (
    `La fecha de hoy es ${hoy} (AAAA-MM-DD). Un mes posterior a hoy todavía no ocurre: ` +
    `si en un mes futuro hay "programado" y "recibido" en cero, es lo que falta por cobrar, ` +
    `no un atraso ni una cobranza detenida. Solo hay atraso en meses ya transcurridos.`
  );
}

export type MensajeDelChat = {
  rol: "user" | "assistant";
  texto: string;
};

export type RespuestaDelAsistente = {
  texto: string;
  herramientasUsadas: string[];
};

/** Quien consume el stream: la ruta HTTP lo escribe al cable, el script lo junta. */
export type EmisorDeEventos = (evento: EventoDelAsistente) => void;

/** El catálogo neutral de `herramientas.ts`, traducido al formato que pide OpenRouter/OpenAI. */
function comoHerramientasDeOpenAI(
  catalogo: ReturnType<typeof catalogoDeHerramientas>,
): ChatCompletionTool[] {
  return catalogo.map((h) => ({
    type: "function",
    function: {
      name: h.definicion.name,
      description: h.definicion.description,
      parameters: h.definicion.parametros,
    },
  }));
}

/** Los `arguments` de una llamada (JSON en texto) → objeto; vacío o roto = `{}` (la herramienta decide si le falta algo). */
function argumentosDeLlamada(texto: string): unknown {
  if (texto.trim() === "") return {};
  try {
    return JSON.parse(texto);
  } catch {
    return {};
  }
}

/**
 * Una llamada a herramienta reconstruida a partir de los fragmentos del
 * stream. OpenAI/OpenRouter mandan `id`/`name` en el primer fragmento de
 * cada llamada y los `arguments` a pedazos después, identificados por
 * `index` — no por `id`, que en los fragmentos siguientes viene vacío.
 */
type LlamadaAcumulada = { id: string; name: string; arguments: string };

/**
 * Responde una conversación completa (el historial, no solo el último
 * mensaje — la API es sin estado) para un proyecto y un `Alcance` ya
 * resueltos, emitiendo eventos conforme avanza. Termina siempre con un
 * evento `fin` o `error`; si lanza, es porque ni siquiera pudo empezar (sin
 * key, historial vacío) y quien llama decide cómo reportarlo.
 */
export async function responderAlAsistenteEnFlujo(
  alcance: Alcance,
  proyectoId: string,
  historial: readonly MensajeDelChat[],
  emitir: EmisorDeEventos,
): Promise<void> {
  if (historial.length === 0) {
    throw new Error("El historial no puede venir vacío.");
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error(
      "OPENROUTER_API_KEY no está configurada. Agréguela a .env.local y a " +
        "las variables de entorno de Vercel antes de usar el asistente.",
    );
  }

  const client = new OpenAI({
    apiKey,
    baseURL: "https://openrouter.ai/api/v1",
  });

  const catalogo = catalogoDeHerramientas(alcance, proyectoId);
  const porNombre = new Map(catalogo.map((h) => [h.definicion.name, h]));
  const tools = comoHerramientasDeOpenAI(catalogo);

  const instrucciones = await instruccionesVigentes(alcance.organizacionId);

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: construirSystemPrompt(instrucciones) },
    ...historial.map(
      (m): ChatCompletionMessageParam => ({ role: m.rol, content: m.texto }),
    ),
  ];

  const herramientasUsadas = new Set<string>();
  // Task 048: todo lo que devolvieron las herramientas, para el candado de cifras.
  const resultados: ResultadoDeHerramienta[] = [];
  let corregida = false;

  for (let vuelta = 0; vuelta < MAXIMO_DE_VUELTAS; vuelta++) {
    const stream = await client.chat.completions.create({
      model: MODELO,
      max_tokens: MAX_TOKENS,
      messages,
      tools,
      stream: true,
    });

    let contenido = "";
    let razonDeFin: string | null = null;
    const llamadas = new Map<number, LlamadaAcumulada>();

    for await (const fragmento of stream) {
      const eleccion = fragmento.choices[0];
      if (!eleccion) continue;

      const delta = eleccion.delta;
      // Task 048: el texto ya NO se emite mientras llega. Lo que el modelo
      // escribe antes de llamar herramientas no se muestra nunca (ahí fue
      // donde DeepSeek inventó cifras), y la respuesta final se emite solo
      // después de pasar el candado de cifras.
      if (delta.content) contenido += delta.content;

      for (const pedazo of delta.tool_calls ?? []) {
        const previa = llamadas.get(pedazo.index) ?? {
          id: "",
          name: "",
          arguments: "",
        };
        llamadas.set(pedazo.index, {
          id: pedazo.id ?? previa.id,
          name: previa.name + (pedazo.function?.name ?? ""),
          arguments: previa.arguments + (pedazo.function?.arguments ?? ""),
        });
      }

      if (eleccion.finish_reason) razonDeFin = eleccion.finish_reason;
    }

    if (llamadas.size === 0) {
      if (razonDeFin === "length") {
        emitir({
          tipo: "error",
          mensaje:
            "La respuesta se cortó por longitud. Pregunta algo más acotado.",
        });
        return;
      }
      // Regla 1, en código: cada monto del texto tiene que estar en lo que
      // devolvieron las herramientas. Una oportunidad de corregir; si
      // insiste, error en vez de una cifra inventada en pantalla.
      if (contenido.trim().length === 0) {
        emitir({ tipo: "error", mensaje: "El asistente no generó una respuesta. Vuelve a preguntar." });
        return;
      }
      // Respaldo: lo que devolvieron las herramientas, más las cifras del
      // historial (lo que escribió el usuario y respuestas ya verificadas).
      const respaldo = new Set([
        ...respaldoDeLlamadas(resultados),
        ...respaldoDeTextos(historial.map((m) => m.texto)),
      ]);
      const sinRespaldo = cifrasSinRespaldo(contenido, respaldo);
      if (sinRespaldo.length > 0) {
        console.warn(`[asistente] cifras sin respaldo (${MODELO}): ${sinRespaldo.join(", ")}`);
        if (!corregida) {
          corregida = true;
          messages.push(
            { role: "assistant", content: contenido },
            {
              role: "user",
              content:
                `Tu respuesta citó cifras que no aparecen en ningún resultado de herramienta: ${sinRespaldo.join(", ")}. ` +
                "Vuelve a responder usando solo cifras que vengan literalmente de una herramienta (llámala si hace falta), " +
                "sin redondear ni calcular. Si no la tienes, di que no está disponible.",
            },
          );
          continue;
        }
        emitir({
          tipo: "error",
          mensaje:
            "No muestro esta respuesta: citaba cifras que no salieron de una consulta a la base. Pregunta de nuevo, de forma más concreta.",
        });
        return;
      }
      emitir({ tipo: "texto", delta: contenido });
      emitir({ tipo: "fin", herramientasUsadas: [...herramientasUsadas] });
      return;
    }

    // El turno del modelo, reconstruido tal cual lo pidió, para que la
    // siguiente vuelta tenga el mismo historial que tendría sin streaming.
    const toolCalls: ChatCompletionMessageFunctionToolCall[] = [...llamadas.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, llamada]) => ({
        id: llamada.id,
        type: "function",
        function: { name: llamada.name, arguments: llamada.arguments },
      }));
    messages.push({
      role: "assistant",
      content: contenido.length > 0 ? contenido : null,
      tool_calls: toolCalls,
    });

    for (const llamada of toolCalls) {
      emitir({ tipo: "herramienta", nombre: llamada.function.name });
      herramientasUsadas.add(llamada.function.name);
      const herramienta = porNombre.get(llamada.function.name);

      let resultado: string;
      if (!herramienta) {
        resultado = `Herramienta desconocida: "${llamada.function.name}".`;
      } else {
        try {
          resultado = JSON.stringify(await herramienta.ejecutar(argumentosDeLlamada(llamada.function.arguments)));
        } catch (error) {
          // El detalle (puede traer SQL o nombres de tablas) va al log del servidor, no al modelo.
          console.error(`[asistente] Falló la herramienta ${llamada.function.name}:`, error);
          resultado = "Error al ejecutar la herramienta: no se pudo consultar. Dilo así, sin inventar el dato.";
        }
      }

      resultados.push({ resultado, sinRespaldoDeCifras: herramienta?.definicion.sinRespaldoDeCifras });
      messages.push({
        role: "tool",
        tool_call_id: llamada.id,
        content: resultado,
      });
    }
  }

  emitir({
    tipo: "error",
    mensaje: `El asistente no terminó en ${MAXIMO_DE_VUELTAS} vueltas — revisa si está en un ciclo de herramientas.`,
  });
}

/**
 * La misma conversación, sin streaming: junta los eventos y devuelve el
 * texto completo. Es lo que usa `lib/probar-asistente.ts`. Un evento
 * `error` a media respuesta se convierte en excepción para que el script
 * lo reporte como falla, no como respuesta.
 */
export async function responderAlAsistente(
  alcance: Alcance,
  proyectoId: string,
  historial: readonly MensajeDelChat[],
): Promise<RespuestaDelAsistente> {
  let texto = "";
  let herramientasUsadas: string[] = [];
  let error: string | null = null;

  await responderAlAsistenteEnFlujo(alcance, proyectoId, historial, (evento) => {
    switch (evento.tipo) {
      case "texto":
        texto += evento.delta;
        break;
      case "fin":
        herramientasUsadas = evento.herramientasUsadas;
        break;
      case "error":
        error = evento.mensaje;
        break;
      case "herramienta":
        break;
    }
  });

  if (error !== null) throw new Error(error);

  return { texto: texto.trim(), herramientasUsadas };
}
