"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import {
  guardarInstruccionesDelAsistente,
  type ResultadoInstrucciones,
} from "@/app/actions/asistente-instrucciones";
import { Boton } from "@/components/ui/boton";

/**
 * El bloque editable de tono/reglas de negocio del asistente — task 038
 * Fase 3. Mismo patrón que `components/obra/formulario-contrato.tsx`:
 * `useActionState` + un `BotonGuardar` aparte, porque `useFormStatus` tiene
 * que vivir en un hijo del `<form>`.
 *
 * Sin mensaje de éxito propio: el `<textarea>` ya sigue mostrando lo que se
 * guardó (queda como `defaultValue` de la próxima carga de la página, vía
 * `revalidatePath`), y el historial de abajo —en el server component— se
 * actualiza solo. Repetir "guardado" aquí sería un segundo lugar diciendo lo
 * mismo que ya se ve en pantalla.
 */

const claseCampo =
  "w-full resize-y rounded-[6px] border bg-elevated px-3 py-2 text-dato text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function BotonGuardar() {
  const { pending } = useFormStatus();

  return (
    <Boton type="submit" disabled={pending}>
      {pending ? "Guardando…" : "Guardar"}
    </Boton>
  );
}

export function FormularioInstruccionesAsistente({
  valorActual,
}: {
  valorActual: string;
}) {
  const [resultado, accion] = useActionState<ResultadoInstrucciones | null, FormData>(
    guardarInstruccionesDelAsistente,
    null,
  );

  return (
    <form action={accion} className="space-y-2">
      <label className="block space-y-1">
        <span className="block text-micro uppercase tracking-[.08em] text-muted-foreground">
          Instrucciones adicionales
        </span>
        <textarea
          name="texto"
          rows={6}
          defaultValue={valorActual}
          placeholder={
            "Por ejemplo: 'usa la palabra unidad en vez de departamento', " +
            "o 'menciona primero la cobranza antes que los gastos'."
          }
          className={claseCampo}
        />
      </label>

      <p className="text-nota text-muted-foreground">
        Esto se agrega DESPUÉS de las reglas de seguridad del asistente —
        tono, vocabulario, énfasis de negocio. No es el lugar para decidir
        qué cifra es verdadera: eso lo siguen protegiendo las reglas fijas,
        sin importar lo que se escriba aquí.
      </p>

      <div className="flex items-center gap-3">
        <BotonGuardar />
        {resultado && !resultado.ok && (
          <span className="text-nota text-destructive">{resultado.mensaje}</span>
        )}
      </div>
    </form>
  );
}
