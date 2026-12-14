/**
 * El protocolo entre el servidor y la interfaz del chat — task 024, Fase 2.
 *
 * Lógica pura, sin `server-only` y sin importar nada del proyecto: lo cargan
 * los dos lados (la ruta `app/api/asistente/route.ts` para escribir, el hook
 * `lib/asistente/usar-chat.ts` para leer) y `lib/pruebas-asistente-protocolo.ts`
 * con `node --experimental-strip-types`. Misma razón que `lib/carga.ts`: lo
 * que decide la forma de un mensaje se prueba sin red y sin base.
 *
 * Formato del cable: **NDJSON** — un evento JSON por línea. Se eligió sobre
 * Server-Sent Events porque `fetch` + `ReadableStream` lo leen sin ayuda y no
 * hay que reimplementar el parser de `event:`/`data:` en el cliente; y sobre
 * "texto plano a chorro" porque el chat necesita distinguir *tres* cosas que
 * llegan por el mismo canal: los tokens de la respuesta, qué herramienta se
 * llamó (la trazabilidad de la cifra, §2.4 del task doc) y un error que
 * ocurra a media respuesta.
 *
 * Los límites de abajo son validación en la frontera (regla de
 * `coding-style.md`: "validate at system boundaries"). El consumo de IA lo
 * paga Riberalta directo (task 024 §4, pregunta 4): sin un tope, una sola
 * petición con un historial gigante es costo real. No sustituyen a un
 * rate limit por usuario — eso sigue abierto en el task doc — pero acotan lo
 * que UNA petición puede pedir.
 */

export type RolDelChat = "user" | "assistant";

/** Un mensaje tal como viaja del cliente al servidor (y como se guarda en memoria del cliente). */
export type MensajeDelCable = {
  rol: RolDelChat;
  texto: string;
};

export type EventoDelAsistente =
  /** El modelo pidió una herramienta; la interfaz lo muestra como "consultando…". */
  | { tipo: "herramienta"; nombre: string }
  /** Un fragmento de la respuesta final, en orden. */
  | { tipo: "texto"; delta: string }
  /** Terminó bien. Las herramientas, sin repetir, para la cita al pie. */
  | { tipo: "fin"; herramientasUsadas: string[] }
  /** Terminó mal. El texto ya recibido se conserva; esto se pinta aparte. */
  | { tipo: "error"; mensaje: string };

/**
 * Cuántos mensajes (de los dos roles) acepta una petición. La API es sin
 * estado y el cliente manda el historial completo cada vez: sin tope, cada
 * pregunta nueva sería más cara que la anterior sin límite.
 */
export const MAXIMO_DE_MENSAJES = 40;

/** Caracteres por mensaje. Es una pregunta de chat, no un documento. */
export const MAXIMO_DE_CARACTERES = 2_000;

/**
 * Nombre legible de cada herramienta del catálogo, para la cita al pie de la
 * respuesta ("según el inventario del proyecto"). Vive aquí y no en
 * `herramientas.ts` porque ese módulo importa `lib/queries/lectura.ts`
 * (servidor) y el componente del chat es cliente. Si el catálogo gana una
 * herramienta, gana una etiqueta aquí — y `pruebas-asistente-protocolo.ts`
 * no lo puede verificar solo (no puede cargar el catálogo); queda como
 * nota en el task doc.
 */
export const ETIQUETAS_DE_HERRAMIENTAS: Readonly<Record<string, string>> = {
  valor_del_proyecto: "Valor del proyecto",
  pyl_del_proyecto: "Estado de resultados",
  inventario_del_proyecto: "Inventario",
  egresos_por_partida: "Egresos por partida",
  real_vs_presupuesto: "Real vs. presupuesto",
  cobranza_mensual: "Cobranza mensual",
  cobranza_por_unidad: "Cobranza por unidad",
  capital_del_proyecto: "Capital",
  ubicacion_de_unidad: "Ubicación en la fachada",
};

export function etiquetaDeHerramienta(nombre: string): string {
  return ETIQUETAS_DE_HERRAMIENTAS[nombre] ?? nombre;
}

export type ValidacionDeHistorial =
  | { ok: true; historial: MensajeDelCable[] }
  | { ok: false; mensaje: string };

/**
 * Valida lo que llegó del cliente antes de que toque el modelo. Devuelve una
 * copia limpia (solo `rol` y `texto`, texto recortado) — nunca el objeto
 * original, para que nada que el cliente haya agregado de más siga viaje.
 */
export function validarHistorial(valor: unknown): ValidacionDeHistorial {
  if (!Array.isArray(valor) || valor.length === 0) {
    return { ok: false, mensaje: "El historial no puede venir vacío." };
  }
  if (valor.length > MAXIMO_DE_MENSAJES) {
    return {
      ok: false,
      mensaje: `La conversación es muy larga (máximo ${MAXIMO_DE_MENSAJES} mensajes). Empieza una nueva.`,
    };
  }

  const historial: MensajeDelCable[] = [];
  for (const item of valor) {
    if (typeof item !== "object" || item === null) {
      return { ok: false, mensaje: "Un mensaje del historial no tiene forma de mensaje." };
    }
    const { rol, texto } = item as { rol?: unknown; texto?: unknown };
    if (rol !== "user" && rol !== "assistant") {
      return { ok: false, mensaje: "Un mensaje del historial trae un rol que no existe." };
    }
    if (typeof texto !== "string") {
      return { ok: false, mensaje: "Un mensaje del historial no trae texto." };
    }
    const recortado = texto.trim();
    if (recortado.length > MAXIMO_DE_CARACTERES) {
      return {
        ok: false,
        mensaje: `Un mensaje es demasiado largo (máximo ${MAXIMO_DE_CARACTERES} caracteres).`,
      };
    }
    historial.push({ rol, texto: recortado });
  }

  const ultimo = historial[historial.length - 1];
  if (ultimo.rol !== "user") {
    return { ok: false, mensaje: "El último mensaje tiene que ser una pregunta del usuario." };
  }
  if (ultimo.texto.length === 0) {
    return { ok: false, mensaje: "La pregunta no puede venir vacía." };
  }

  return { ok: true, historial };
}

export function serializarEvento(evento: EventoDelAsistente): string {
  return `${JSON.stringify(evento)}\n`;
}

/**
 * Parte un trozo del stream en eventos completos. Devuelve los eventos que
 * cerraron con `\n` y lo que sobró (una línea a medias) para pegarlo al
 * trozo siguiente — `fetch` entrega el cuerpo en fragmentos que no respetan
 * los límites de línea.
 *
 * Una línea que no parsea se reporta como evento de error en vez de tirar
 * el resto: es la única forma de que un cable roto se vea en pantalla como
 * "algo falló" y no como un chat congelado.
 */
export function extraerEventos(
  buffer: string,
): { eventos: EventoDelAsistente[]; resto: string } {
  const lineas = buffer.split("\n");
  const resto = lineas.pop() ?? "";
  const eventos: EventoDelAsistente[] = [];

  for (const linea of lineas) {
    if (linea.trim().length === 0) continue;
    const evento = parsearEvento(linea);
    eventos.push(
      evento ?? {
        tipo: "error",
        mensaje: "La respuesta del servidor llegó en un formato que no se reconoce.",
      },
    );
  }

  return { eventos, resto };
}

function parsearEvento(linea: string): EventoDelAsistente | null {
  let crudo: unknown;
  try {
    crudo = JSON.parse(linea);
  } catch {
    return null;
  }
  if (typeof crudo !== "object" || crudo === null) return null;
  const e = crudo as Record<string, unknown>;

  switch (e.tipo) {
    case "herramienta":
      return typeof e.nombre === "string" ? { tipo: "herramienta", nombre: e.nombre } : null;
    case "texto":
      return typeof e.delta === "string" ? { tipo: "texto", delta: e.delta } : null;
    case "fin":
      return Array.isArray(e.herramientasUsadas) &&
        e.herramientasUsadas.every((h) => typeof h === "string")
        ? { tipo: "fin", herramientasUsadas: e.herramientasUsadas as string[] }
        : null;
    case "error":
      return typeof e.mensaje === "string" ? { tipo: "error", mensaje: e.mensaje } : null;
    default:
      return null;
  }
}
