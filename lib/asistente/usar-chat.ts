"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  extraerEventos,
  type EventoDelAsistente,
  type MensajeDelCable,
  type RolDelChat,
} from "@/lib/asistente/protocolo";

/**
 * El estado del chat del asistente, del lado del navegador — task 024, Fase 2.
 *
 * Lee el cable NDJSON de `app/api/asistente/route.ts` (ver `protocolo.ts`) y
 * lo convierte en la lista de mensajes que el componente solo pinta. La
 * conversación vive en memoria del componente montado y en ningún otro lado:
 * la decisión del task 024 §3 es un MVP sin persistencia, así que cerrar la
 * página es cerrar la conversación, a propósito.
 *
 * Cada envío manda el historial completo (la API es sin estado) y recibe por
 * el mismo canal qué herramienta consultó el modelo, los fragmentos de la
 * respuesta y un posible error a media respuesta. Las herramientas se guardan
 * en el mensaje porque son la trazabilidad de la cifra (§2.4).
 *
 * Toda actualización de `mensajes` crea arreglos y objetos nuevos — regla de
 * inmutabilidad de `coding-style.md`; ninguna muta un mensaje ya emitido.
 */

export type MensajeEnPantalla = {
  id: string;
  rol: RolDelChat;
  texto: string;
  /** Herramientas consultadas, sin repetir y en orden de llegada. */
  herramientas: string[];
  /** Solo el último mensaje del asistente, mientras el stream sigue abierto. */
  enCurso: boolean;
};

export type ChatDelAsistente = {
  mensajes: MensajeEnPantalla[];
  enCurso: boolean;
  error: string | null;
  enviar: (texto: string) => Promise<void>;
  reiniciar: () => void;
};

const RUTA_DE_LA_API = "/api/asistente";
const MENSAJE_SESION_EXPIRADA = "Tu sesión expiró, recarga la página";
const MENSAJE_RESPUESTA_CORTADA = "La respuesta se cortó";
const MENSAJE_SIN_RED = "No se pudo conectar con el asistente. Revisa tu conexión e inténtalo de nuevo.";
/** Un cuerpo de error más largo que esto es una página HTML, no un mensaje. */
const LARGO_MAXIMO_DE_MENSAJE_DE_ERROR = 300;

/** Con qué terminó el stream: el evento terminal, o `null` si se cerró sin él. */
type CierreDelStream = Extract<EventoDelAsistente, { tipo: "fin" | "error" }> | null;

export function useChatDelAsistente(proyectoId: string): ChatDelAsistente {
  const [mensajes, setMensajes] = useState<MensajeEnPantalla[]>([]);
  const [error, setError] = useState<string | null>(null);
  // La petición en vuelo. Sirve de candado síncrono (el estado de React llega
  // un render tarde) y para abortarla al reiniciar o al desmontar.
  const controladorRef = useRef<AbortController | null>(null);
  const montadoRef = useRef(false);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      controladorRef.current?.abort();
      controladorRef.current = null;
    };
  }, []);

  // Después de desmontar no se toca el estado: el stream puede seguir
  // entregando un trozo entre el `abort()` y el rechazo del `read()`.
  const actualizarMensaje = useCallback(
    (id: string, cambio: (mensaje: MensajeEnPantalla) => MensajeEnPantalla) => {
      if (!montadoRef.current) return;
      setMensajes((previos) => previos.map((m) => (m.id === id ? cambio(m) : m)));
    },
    [],
  );

  // Conserva lo que alcanzó a llegar; si no llegó nada, el globo vacío se va.
  const fallar = useCallback((id: string, mensaje: string) => {
    if (!montadoRef.current) return;
    setError(mensaje);
    setMensajes((previos) =>
      previos.flatMap((m) => {
        if (m.id !== id) return [m];
        return m.texto.length === 0 ? [] : [{ ...m, enCurso: false }];
      }),
    );
  }, []);

  const aplicarEvento = useCallback(
    (id: string, evento: EventoDelAsistente) => {
      switch (evento.tipo) {
        case "herramienta":
          actualizarMensaje(id, (m) =>
            m.herramientas.includes(evento.nombre)
              ? m
              : { ...m, herramientas: [...m.herramientas, evento.nombre] },
          );
          return;
        case "texto":
          actualizarMensaje(id, (m) => ({ ...m, texto: m.texto + evento.delta }));
          return;
        case "fin":
          actualizarMensaje(id, (m) => ({ ...m, herramientas: evento.herramientasUsadas, enCurso: false }));
          return;
        case "error":
          fallar(id, evento.mensaje);
          return;
      }
    },
    [actualizarMensaje, fallar],
  );

  const enviar = useCallback(
    async (texto: string): Promise<void> => {
      const pregunta = texto.trim();
      if (pregunta.length === 0 || controladorRef.current !== null) return;

      const controlador = new AbortController();
      controladorRef.current = controlador;

      const mensajeUsuario = crearMensaje("user", pregunta, false);
      const marcador = crearMensaje("assistant", "", true);
      const idRespuesta = marcador.id;
      // Al cable van solo `rol` y `texto` — `validarHistorial()` del servidor
      // descartaría lo demás, pero no hay por qué mandarlo.
      const historial: MensajeDelCable[] = [...mensajes, mensajeUsuario]
        .filter((m) => !m.enCurso)
        .map((m) => ({ rol: m.rol, texto: m.texto }));

      setError(null);
      setMensajes((previos) => [...previos, mensajeUsuario, marcador]);

      try {
        const respuesta = await fetch(RUTA_DE_LA_API, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ proyectoId, historial }),
          signal: controlador.signal,
        });
        // El middleware manda a `/login` cuando no hay sesión; `fetch` sigue
        // la redirección solo y entregaría el HTML del login como si fuera
        // respuesta. Se detecta antes de intentar leerlo como NDJSON.
        if (respuesta.redirected || respuesta.status === 401) {
          throw new Error(MENSAJE_SESION_EXPIRADA);
        }
        if (!respuesta.ok) throw new Error(await leerMensajeDeError(respuesta));
        if (!respuesta.body) throw new Error(MENSAJE_RESPUESTA_CORTADA);

        const cierre = await consumirStream(respuesta.body, (evento) =>
          aplicarEvento(idRespuesta, evento),
        );
        if (cierre === null) fallar(idRespuesta, MENSAJE_RESPUESTA_CORTADA);
      } catch (excepcion: unknown) {
        // Abortada por `reiniciar()` o por desmontar: no hay nadie a quien avisar.
        if (controlador.signal.aborted) return;
        fallar(idRespuesta, describirExcepcion(excepcion));
      } finally {
        if (controladorRef.current === controlador) controladorRef.current = null;
      }
    },
    [mensajes, proyectoId, aplicarEvento, fallar],
  );

  const reiniciar = useCallback(() => {
    controladorRef.current?.abort();
    controladorRef.current = null;
    setMensajes([]);
    setError(null);
  }, []);

  return { mensajes, enCurso: mensajes.some((m) => m.enCurso), error, enviar, reiniciar };
}

/**
 * Lee el cuerpo trozo a trozo y entrega cada evento completo. `fetch` no
 * respeta los límites de línea, así que lo que sobra de un trozo se pega al
 * siguiente (`extraerEventos` devuelve ese `resto`). Termina en el primer
 * `fin` o `error`: después de eso el servidor ya no tiene nada que decir.
 */
async function consumirStream(
  cuerpo: ReadableStream<Uint8Array>,
  alEvento: (evento: EventoDelAsistente) => void,
): Promise<CierreDelStream> {
  const lector = cuerpo.getReader();
  const decodificador = new TextDecoder();
  let pendiente = "";

  try {
    while (true) {
      const { done, value } = await lector.read();
      // Al cerrar, se vacía el decodificador y se fuerza el cierre de la
      // última línea por si el servidor no mandó el `\n` final.
      const trozo = done ? `${decodificador.decode()}\n` : decodificador.decode(value, { stream: true });
      const { eventos, resto } = extraerEventos(pendiente + trozo);
      pendiente = resto;

      for (const evento of eventos) {
        alEvento(evento);
        if (evento.tipo === "fin" || evento.tipo === "error") return evento;
      }
      if (done) return null;
    }
  } finally {
    await lector.cancel().catch(() => undefined);
  }
}

async function leerMensajeDeError(respuesta: Response): Promise<string> {
  const generico = `El asistente no respondió (HTTP ${respuesta.status}).`;
  const cuerpo = (await respuesta.text().catch(() => "")).trim();
  if (cuerpo.length === 0) return generico;

  try {
    const json: unknown = JSON.parse(cuerpo);
    if (typeof json === "object" && json !== null && "mensaje" in json) {
      const { mensaje } = json as { mensaje: unknown };
      if (typeof mensaje === "string" && mensaje.length > 0) return mensaje;
    }
  } catch {
    // No era JSON: se intenta como texto plano.
  }

  const pareceHtml = cuerpo.startsWith("<");
  return !pareceHtml && cuerpo.length <= LARGO_MAXIMO_DE_MENSAJE_DE_ERROR ? cuerpo : generico;
}

function describirExcepcion(excepcion: unknown): string {
  // `fetch` rechaza con `TypeError` cuando no hay red o el servidor no contesta.
  if (excepcion instanceof TypeError) return MENSAJE_SIN_RED;
  if (excepcion instanceof Error && excepcion.message.length > 0) return excepcion.message;
  return "Algo falló al consultar al asistente.";
}

function crearMensaje(rol: RolDelChat, texto: string, enCurso: boolean): MensajeEnPantalla {
  return { id: nuevoId(), rol, texto, herramientas: [], enCurso };
}

function nuevoId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
