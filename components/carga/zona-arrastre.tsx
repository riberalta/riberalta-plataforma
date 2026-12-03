"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { subirDocumento, type ResultadoSubida } from "@/app/actions/ingesta";
import { cn } from "@/lib/cn";
import type { ModuloCarga } from "@/lib/carga";

/**
 * Arrastrar-y-soltar (o elegir) el archivo de un módulo — task 022 B.4.
 *
 * ---------------------------------------------------------------------------
 * Sube en cuanto hay un archivo, sin un segundo clic
 * ---------------------------------------------------------------------------
 * Ni el arrastre ni el selector nativo dejan un botón "Subir" de por medio:
 * en cuanto `<input type="file">` tiene un archivo —por el `<input
 * onChange>` del selector, o porque el `drop` le asignó uno vía
 * `DataTransfer`— el formulario se manda solo con `requestSubmit()`. Es la
 * promesa del wireframe ("sube tu Excel como lo tienes"): un paso, no dos.
 *
 * ---------------------------------------------------------------------------
 * `<input type="file">`, no un estado de React con el `File`
 * ---------------------------------------------------------------------------
 * El input sigue siendo la fuente de verdad del archivo — incluido cuando lo
 * puso el `drop` — porque `useActionState` lee el `FormData` del `<form>` en
 * el envío, y `FormData` solo recoge lo que hay en los controles del
 * formulario. Guardar el `File` aparte en un `useState` y no en el input
 * significaría construir el `FormData` a mano.
 *
 * ---------------------------------------------------------------------------
 * La validación aquí es cortesía, no la frontera
 * ---------------------------------------------------------------------------
 * `disabled` en el drop-zone es UX (evita una carrera visual de dos subidas a
 * la vez para el mismo módulo), no autorización: `subirDocumento()` vuelve a
 * comprobar el alcance, el rol y el archivo del lado del servidor sin confiar
 * en nada de lo que decide este componente.
 */

function BotonExaminar({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <span className="text-dato font-medium text-primary underline underline-offset-2">
      {pending ? "Subiendo…" : disabled ? "En proceso…" : "elige un archivo"}
    </span>
  );
}

export function ZonaArrastre({
  proyectoId,
  modulo,
  disabled = false,
  onResultado,
}: {
  proyectoId: string;
  modulo: ModuloCarga;
  disabled?: boolean;
  onResultado: (resultado: ResultadoSubida) => void;
}) {
  const [resultado, accion] = useActionState<ResultadoSubida | null, FormData>(
    subirDocumento,
    null,
  );
  const [arrastrando, setArrastrando] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!resultado) return;
    onResultado(resultado);
    // Limpia el input después de cada intento —éxito, duplicado o error— para
    // que el mismo archivo se pueda volver a soltar/elegir. Sin esto, elegir
    // dos veces seguidas el mismo archivo por el selector nativo no dispara
    // `onChange` la segunda vez, porque el valor del input no cambió.
    if (inputRef.current) inputRef.current.value = "";
    // `onResultado` es la referencia del padre en este render; no se incluye
    // en las dependencias porque solo debe correr cuando `resultado` cambia
    // —no en cada re-render del padre, que recrearía la función.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultado]);

  function archivoElegido() {
    if (!disabled) formRef.current?.requestSubmit();
  }

  function alSoltar(evento: React.DragEvent<HTMLDivElement>) {
    evento.preventDefault();
    setArrastrando(false);
    if (disabled) return;

    const archivo = evento.dataTransfer.files?.[0];
    if (!archivo || !inputRef.current) return;

    const transferencia = new DataTransfer();
    transferencia.items.add(archivo);
    inputRef.current.files = transferencia.files;
    archivoElegido();
  }

  return (
    <form ref={formRef} action={accion}>
      <input type="hidden" name="proyectoId" value={proyectoId} />
      <input type="hidden" name="modulo" value={modulo} />
      {/*
        Oculto y fuera del orden de tabulación a propósito — code review de
        B.3-B.5 (hallazgo MEDIUM). `sr-only` sin `tabIndex={-1}` dejaba este
        input alcanzable por Tab justo antes del botón "elige un archivo",
        sin ningún indicador de foco visible (WCAG 2.4.7) — un control fantasma
        para quien navega con teclado. El botón de abajo es el único punto de
        entrada real; este input es solo el almacén del archivo que el
        formulario manda.
      */}
      <input
        ref={inputRef}
        type="file"
        name="archivo"
        required
        disabled={disabled}
        accept=".xlsx,.xlsb,.xls,.csv"
        onChange={archivoElegido}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={alSoltar}
        className={cn(
          "flex flex-col items-center justify-center gap-1 rounded-[6px] border border-dashed p-4 text-center transition-colors",
          disabled
            ? "border-border bg-muted/40 opacity-60"
            : arrastrando
              ? "border-primary bg-primary/5"
              : "border-border bg-elevated",
        )}
      >
        <p className="text-nota text-muted-foreground">
          Arrastra el archivo aquí, o{" "}
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            <BotonExaminar disabled={disabled} />
          </button>
        </p>
        <p className="text-micro text-muted-foreground">.xlsx, .xlsb, .xls o .csv — máximo 25 MB</p>
      </div>

      {resultado && !resultado.ok && (
        <p role="alert" className="mt-2 text-nota text-danger">
          {resultado.mensaje}
        </p>
      )}
    </form>
  );
}
