"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { Dialogo } from "@/components/ui/dialogo";
import { Boton } from "@/components/ui/boton";
import { invitarUsuario, type ResultadoEquipo } from "@/app/actions/equipo";

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";

const claseEtiqueta =
  "block text-micro uppercase tracking-[.08em] text-muted-foreground";

function BotonInvitar() {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={pending}>
      {pending ? "Invitando…" : "Invitar"}
    </Boton>
  );
}

/**
 * El diálogo de invitación — task 013 Fase 2, Decisión 6 ya resuelta: dos
 * roles, `admin`/`editor` (mostrado como "Usuario"). Nunca `owner` (lo
 * reparte solo otro `owner`) ni `viewer`/`agente` (no se ofrecen desde esta
 * pantalla).
 */
export function DialogoInvitar({
  abierto,
  onCerrar,
}: {
  abierto: boolean;
  onCerrar: () => void;
}) {
  const [resultado, accion] = useActionState<ResultadoEquipo | null, FormData>(
    invitarUsuario,
    null,
  );

  // Se cierra solo al confirmar el envío — el mismo patrón que el resto del
  // producto usa para no dejar un formulario "en blanco" abierto después de
  // que ya funcionó.
  useEffect(() => {
    if (resultado?.ok) onCerrar();
  }, [resultado, onCerrar]);

  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} titulo="Invitar a alguien">
      <form action={accion} className="space-y-3">
        <label className="block space-y-1">
          <span className={claseEtiqueta}>Nombre</span>
          <input type="text" name="nombre" required className={claseCampo} />
        </label>

        <label className="block space-y-1">
          <span className={claseEtiqueta}>Correo</span>
          <input type="email" name="email" required className={claseCampo} />
        </label>

        <fieldset className="space-y-2">
          <legend className={claseEtiqueta}>Rol</legend>

          <label className="flex items-start gap-2 rounded-[6px] border p-2">
            <input type="radio" name="rol" value="admin" className="mt-1" />
            <span>
              <span className="block text-dato font-medium">Admin</span>
              <span className="block text-nota text-muted-foreground">
                Alcanza todos los proyectos de la organización, sin
                necesidad de asignación.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 rounded-[6px] border p-2">
            <input
              type="radio"
              name="rol"
              value="editor"
              defaultChecked
              className="mt-1"
            />
            <span>
              <span className="block text-dato font-medium">Usuario</span>
              <span className="block text-nota text-muted-foreground">
                Alcanza solo los proyectos que le asignes. Dentro de ellos
                lee y escribe, igual que un Admin.
              </span>
            </span>
          </label>
        </fieldset>

        <div className="flex items-center gap-3">
          <BotonInvitar />
          {resultado && !resultado.ok && (
            <span className="text-nota text-destructive">{resultado.mensaje}</span>
          )}
        </div>
      </form>
    </Dialogo>
  );
}
