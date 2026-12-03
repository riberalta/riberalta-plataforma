"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Boton } from "@/components/ui/boton";
import { etiquetaDeHerramienta } from "@/lib/asistente/protocolo";
import { useChatDelAsistente, type MensajeEnPantalla } from "@/lib/asistente/usar-chat";
import { cn } from "@/lib/cn";
import { AuroraAsistente } from "./aurora-asistente";
import { CajaPregunta } from "./caja-pregunta";
import { IconoDestellos } from "./iconos-asistente";

/**
 * El chat del asistente del proyecto — task 024, Fase 2.
 *
 * Vive en dos superficies (decidido con el task 033): la página dedicada
 * `/proyectos/[id]/asistente` (`completo`) y una sección al fondo del resumen
 * del proyecto (`compacto`). En las dos es una sección más de la página, en
 * el flujo normal del documento — **no es un widget flotante**, Alex lo
 * aclaró explícitamente el 6-sep. El formulario va al pie de la sección, no
 * pegado al viewport.
 *
 * El componente solo pinta lo que `useChatDelAsistente()` le da. La cita al
 * pie de cada respuesta ("Según: Inventario · Cobranza mensual") es la
 * trazabilidad del §2.4: cada cifra sale de una herramienta y aquí se dice
 * cuál, con la etiqueta legible de `protocolo.ts`.
 *
 * La respuesta se pinta como texto plano con `whitespace-pre-wrap`: sin
 * librería de markdown, a propósito — una cifra no necesita negritas y una
 * dependencia nueva no se justifica para un MVP.
 *
 * Task 048 — el aspecto. Sin conversación, la sección es una portada: aurora
 * de fondo, encabezado grande, la caja de pregunta centrada y las sugerencias
 * como píldoras debajo. Con conversación, el encabezado se compacta y la
 * lista de mensajes ocupa el centro, con la caja al pie. Solo presentación:
 * el estado y el envío son los mismos de siempre.
 */

const SUGERENCIAS = [
  "¿Cuánto llevamos vendido y cuánto hemos cobrado?",
  "¿Vamos arriba o abajo del presupuesto en Obra?",
  "¿Quién ha aportado capital y cuánto?",
] as const;

const CLASE_BOTON_CHICO = "min-h-7 px-2 text-nota";

export function ChatAsistente({
  proyectoId,
  nombreProyecto,
  variante,
}: {
  proyectoId: string;
  nombreProyecto: string;
  variante: "completo" | "compacto";
}) {
  const { mensajes, enCurso, error, enviar, reiniciar } = useChatDelAsistente(proyectoId);
  const [borrador, setBorrador] = useState("");
  const listaRef = useRef<HTMLDivElement>(null);
  const esCompacto = variante === "compacto";
  const hayConversacion = mensajes.length > 0;

  // Pegado al fondo conforme llegan fragmentos. Se mueve el `scrollTop` del
  // contenedor y no `scrollIntoView`, que en el resumen desplazaría toda la
  // página hasta esta sección con cada token.
  useEffect(() => {
    const lista = listaRef.current;
    if (lista) lista.scrollTop = lista.scrollHeight;
  }, [mensajes]);

  function enviarBorrador(): void {
    const texto = borrador.trim();
    if (texto.length === 0 || enCurso) return;
    setBorrador("");
    void enviar(texto);
  }

  return (
    <section
      className={cn(
        "relative isolate overflow-hidden rounded-card border bg-card shadow-[var(--shadow)]",
        hayConversacion ? "p-4 sm:p-6" : "px-4 pb-8 pt-4 sm:px-8 sm:pb-12",
      )}
    >
      <AuroraAsistente arriba={!hayConversacion} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-micro font-semibold uppercase tracking-[.08em] text-primary">
          <IconoDestellos className="size-3.5" />
          Asistente del proyecto
        </p>
        <div className="flex items-center gap-2">
          {hayConversacion && (
            <Boton variante="fantasma" className={CLASE_BOTON_CHICO} onClick={reiniciar}>
              Nueva conversación
            </Boton>
          )}
          {esCompacto && (
            <Link
              href={`/proyectos/${proyectoId}/asistente`}
              className="text-nota font-medium text-primary hover:underline"
            >
              Abrir el asistente completo
            </Link>
          )}
        </div>
      </div>

      <div className={cn("mx-auto w-full", hayConversacion ? "max-w-3xl" : "max-w-2xl")}>
        <Encabezado nombreProyecto={nombreProyecto} compacto={hayConversacion} />

        <div
          ref={listaRef}
          role="log"
          aria-live="polite"
          aria-relevant="additions text"
          aria-label="Conversación con el asistente"
          className={cn(
            "flex flex-col gap-4 overflow-y-auto",
            hayConversacion && "mt-4 py-1 pr-1",
            hayConversacion &&
              (esCompacto ? "max-h-[26rem]" : "min-h-[50vh] max-h-[calc(100vh-16rem)]"),
          )}
        >
          {mensajes.map((mensaje) => (
            <Mensaje key={mensaje.id} mensaje={mensaje} />
          ))}
        </div>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-[10px] border border-destructive/40 bg-destructive/10 px-3 py-2 text-nota text-destructive"
          >
            {error}
          </p>
        )}

        <div className={hayConversacion ? "mt-4" : "mt-7"}>
          <CajaPregunta
            valor={borrador}
            alCambiar={setBorrador}
            alEnviar={enviarBorrador}
            enCurso={enCurso}
            filas={hayConversacion ? 2 : 3}
          />
        </div>

        {!hayConversacion && (
          <Sugerencias alSugerir={(texto) => void enviar(texto)} deshabilitado={enCurso} />
        )}
      </div>
    </section>
  );
}

function Encabezado({ nombreProyecto, compacto }: { nombreProyecto: string; compacto: boolean }) {
  if (compacto) {
    return (
      <h2 className="mt-2 font-display text-titulo font-semibold leading-tight text-foreground sm:text-seccion">
        Pregúntale lo que quieras a <span className="break-words text-primary">{nombreProyecto}</span>
      </h2>
    );
  }

  return (
    <div className="mt-8 text-center sm:mt-10">
      <h2 className="font-display text-[1.875rem] font-semibold leading-[1.1] text-balance text-foreground sm:text-[2.5rem]">
        Pregúntale lo que quieras a <span className="break-words text-primary">{nombreProyecto}</span>
      </h2>
      <p className="mx-auto mt-3 max-w-xl text-cuerpo text-pretty text-foreground/70">
        Cobranza, egresos, inventario, presupuesto o capital. Cada cifra sale de
        la base; el asistente no calcula ni inventa.
      </p>
    </div>
  );
}

function Sugerencias({
  alSugerir,
  deshabilitado,
}: {
  alSugerir: (texto: string) => void;
  deshabilitado: boolean;
}) {
  return (
    <ul aria-label="Preguntas sugeridas" className="mt-4 flex flex-wrap justify-center gap-2">
      {SUGERENCIAS.map((sugerencia) => (
        <li key={sugerencia}>
          <button
            type="button"
            disabled={deshabilitado}
            onClick={() => alSugerir(sugerencia)}
            className="min-h-8 rounded-full border border-border bg-card/60 px-3.5 py-1.5 text-nota text-foreground/85 backdrop-blur transition-colors hover:border-primary/50 hover:bg-primary/10 hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
          >
            {sugerencia}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Mensaje({ mensaje }: { mensaje: MensajeEnPantalla }) {
  if (mensaje.rol === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md border border-primary/30 bg-primary/12 px-4 py-2.5 text-dato text-foreground sm:max-w-[75%]">
          {mensaje.texto}
        </p>
      </div>
    );
  }

  const esperando = mensaje.enCurso && mensaje.texto.length === 0;
  const ultimaHerramienta = mensaje.herramientas[mensaje.herramientas.length - 1];

  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-primary/35 bg-primary/12 text-primary"
      >
        <IconoDestellos className="size-3.5" />
      </span>
      <div className="min-w-0 max-w-[min(100%,68ch)] flex-1">
        <div className="whitespace-pre-wrap break-words rounded-2xl rounded-tl-md border border-border/80 bg-elevated/70 px-4 py-3 text-dato leading-relaxed text-foreground backdrop-blur">
          {esperando ? (
            <span className="text-nota text-muted-foreground motion-safe:animate-pulse">
              {ultimaHerramienta
                ? `Consultando ${etiquetaDeHerramienta(ultimaHerramienta)}…`
                : "Pensando…"}
            </span>
          ) : (
            mensaje.texto
          )}
        </div>

        {/* La cita al pie: de qué herramientas salió la respuesta (§2.4). */}
        {!mensaje.enCurso && mensaje.herramientas.length > 0 && (
          <p className="mt-1.5 inline-flex rounded-full border border-border/70 bg-card/60 px-2.5 py-0.5 text-micro text-muted-foreground">
            Según: {mensaje.herramientas.map(etiquetaDeHerramienta).join(" · ")}
          </p>
        )}
      </div>
    </div>
  );
}
