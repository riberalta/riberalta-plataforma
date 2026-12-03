"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Boton, type VarianteBoton } from "@/components/ui/boton";

/**
 * Un formulario de un solo botón, para acciones de fila — nació en
 * `/organizacion/equipo` (task 013 Fase 2) y `/organizacion/catalogos`
 * (Fase 3) lo reusa tal cual. Envuelve cualquier Server Action con la forma
 * de `useActionState` (`(previo, formData) => { ok: boolean; mensaje?:
 * string }`) para no repetir el mismo `useActionState`/`useFormStatus` en
 * cada botón de desactivar/reactivar/asignar/revocar/eliminar.
 */

type ResultadoDeAccion = { ok: boolean; mensaje?: string };

function BotonEnvio({
  etiqueta,
  etiquetaEnCurso,
  variante,
  disabled,
  title,
}: {
  etiqueta: string;
  etiquetaEnCurso: string;
  variante?: VarianteBoton;
  disabled?: boolean;
  title?: string;
}) {
  // `useFormStatus` tiene que vivir en un hijo del `<form>` — mismo motivo
  // que `BotonGuardar` de `formulario-contrato.tsx`.
  const { pending } = useFormStatus();

  return (
    <Boton
      type="submit"
      variante={variante}
      disabled={disabled || pending}
      title={title}
    >
      {pending ? etiquetaEnCurso : etiqueta}
    </Boton>
  );
}

export function FormaAccion<T extends ResultadoDeAccion>({
  accion,
  campos,
  etiqueta,
  etiquetaEnCurso,
  variante,
  disabled,
  title,
  className,
}: {
  accion: (previo: T | null, formData: FormData) => Promise<T>;
  /** Campos ocultos del formulario: nombre → valor. */
  campos: Record<string, string>;
  etiqueta: string;
  etiquetaEnCurso: string;
  variante?: VarianteBoton;
  disabled?: boolean;
  title?: string;
  className?: string;
}) {
  const [resultado, ejecutar] = useActionState<T | null, FormData>(accion, null);

  return (
    <form action={ejecutar} className={className}>
      {Object.entries(campos).map(([nombre, valor]) => (
        <input key={nombre} type="hidden" name={nombre} value={valor} />
      ))}
      <BotonEnvio
        etiqueta={etiqueta}
        etiquetaEnCurso={etiquetaEnCurso}
        variante={variante}
        disabled={disabled}
        title={title}
      />
      {resultado && !resultado.ok && resultado.mensaje && (
        <p className="mt-1 text-micro text-destructive">{resultado.mensaje}</p>
      )}
    </form>
  );
}
