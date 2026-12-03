"use client";

import { useId, type FormEvent, type KeyboardEvent } from "react";
import { MAXIMO_DE_CARACTERES } from "@/lib/asistente/protocolo";
import { cn } from "@/lib/cn";
import { IconoCargando, IconoEnviar } from "./iconos-asistente";

/**
 * La caja de pregunta del asistente — task 048. Un `<textarea>` amplio dentro
 * de un panel de vidrio con borde degradado (`.borde-asistente` en
 * `app/globals.css`), que se aviva al enfocar: ese cambio de borde y
 * resplandor es el indicador de foco del campo.
 *
 * Solo pinta y avisa: el borrador y el envío los decide `ChatAsistente`.
 * Enter manda; Shift+Enter baja de línea. Mientras un IME compone (acentos
 * por teclado muerto, por ejemplo) Enter confirma la composición, no envía.
 */
export function CajaPregunta({
  valor,
  alCambiar,
  alEnviar,
  enCurso,
  filas,
}: {
  valor: string;
  alCambiar: (texto: string) => void;
  alEnviar: () => void;
  enCurso: boolean;
  filas: number;
}) {
  const idCampo = useId();
  const idAyuda = useId();
  const puedeEnviar = !enCurso && valor.trim().length > 0;

  function alSometer(evento: FormEvent<HTMLFormElement>): void {
    evento.preventDefault();
    alEnviar();
  }

  function alTeclear(evento: KeyboardEvent<HTMLTextAreaElement>): void {
    if (evento.key !== "Enter" || evento.shiftKey || evento.nativeEvent.isComposing) return;
    evento.preventDefault();
    alEnviar();
  }

  return (
    <form onSubmit={alSometer} className="borde-asistente">
      <div className="rounded-2xl bg-card/80 backdrop-blur-xl">
        <label htmlFor={idCampo} className="sr-only">
          Pregunta para el asistente
        </label>
        <textarea
          id={idCampo}
          name="pregunta"
          rows={filas}
          value={valor}
          onChange={(evento) => alCambiar(evento.target.value)}
          onKeyDown={alTeclear}
          maxLength={MAXIMO_DE_CARACTERES}
          aria-describedby={idAyuda}
          placeholder="Pregunta algo del proyecto…"
          className="block w-full resize-none rounded-t-2xl bg-transparent px-4 pt-3.5 text-cuerpo leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        <div className="flex items-center justify-between gap-3 px-3 pb-3 pt-1">
          <p id={idAyuda} className="pl-1 text-micro text-muted-foreground">
            <span className="hidden sm:inline">Enter envía · Shift+Enter, nueva línea</span>
            <span className="sm:hidden">Enter envía</span>
          </p>
          <button
            type="submit"
            aria-label={enCurso ? "Enviando…" : "Enviar"}
            aria-busy={enCurso}
            disabled={!puedeEnviar}
            className={cn(
              "inline-flex size-9 shrink-0 items-center justify-center rounded-full transition-[background-color,box-shadow,transform] duration-200",
              "bg-primary text-primary-foreground shadow-[0_0_0_1px_hsl(var(--primary)/.4),0_6px_20px_-6px_hsl(var(--primary)/.7)]",
              "hover:shadow-[0_0_0_1px_hsl(var(--primary)/.6),0_8px_24px_-6px_hsl(var(--primary)/.9)] motion-safe:active:scale-95",
              "disabled:pointer-events-none disabled:bg-muted disabled:text-muted-foreground disabled:shadow-[0_0_0_1px_hsl(var(--border))]",
            )}
          >
            {enCurso ? (
              <IconoCargando className="size-4 motion-safe:animate-spin" />
            ) : (
              <IconoEnviar className="size-4" />
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
