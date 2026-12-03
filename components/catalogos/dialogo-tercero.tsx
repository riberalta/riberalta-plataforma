"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { Dialogo } from "@/components/ui/dialogo";
import { Boton } from "@/components/ui/boton";
import {
  crearTerceroAction,
  editarTerceroAction,
  type ResultadoCatalogos,
} from "@/app/actions/catalogos";
import type { Tercero } from "@/lib/queries/catalogos";

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";
const claseEtiqueta =
  "block text-micro uppercase tracking-[.08em] text-muted-foreground";

function BotonGuardar({ texto, textoEnCurso }: { texto: string; textoEnCurso: string }) {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={pending}>
      {pending ? textoEnCurso : texto}
    </Boton>
  );
}

export function DialogoTercero({
  abierto,
  onCerrar,
  tercero,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** `undefined` = crear. Con valor = editar ese tercero. */
  tercero?: Tercero;
}) {
  const accionReal = tercero ? editarTerceroAction : crearTerceroAction;
  const [resultado, accion] = useActionState<ResultadoCatalogos | null, FormData>(
    accionReal,
    null,
  );

  useEffect(() => {
    if (resultado?.ok) onCerrar();
  }, [resultado, onCerrar]);

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={onCerrar}
      titulo={tercero ? `Editar "${tercero.nombre}"` : "Nuevo tercero"}
    >
      <form action={accion} className="space-y-3">
        {tercero && <input type="hidden" name="terceroId" value={tercero.id} />}

        <label className="block space-y-1">
          <span className={claseEtiqueta}>Nombre</span>
          <input
            type="text"
            name="nombre"
            required
            defaultValue={tercero?.nombre}
            className={claseCampo}
          />
        </label>

        <fieldset className="space-y-1">
          <legend className={claseEtiqueta}>Es</legend>
          <div className="flex flex-wrap gap-3">
            <label className="flex items-center gap-1.5 text-dato">
              <input type="checkbox" name="esCliente" defaultChecked={tercero?.esCliente} />
              Cliente
            </label>
            <label className="flex items-center gap-1.5 text-dato">
              <input type="checkbox" name="esProveedor" defaultChecked={tercero?.esProveedor} />
              Proveedor
            </label>
            <label className="flex items-center gap-1.5 text-dato">
              <input type="checkbox" name="esSocio" defaultChecked={tercero?.esSocio} />
              Socio
            </label>
            <label className="flex items-center gap-1.5 text-dato">
              <input type="checkbox" name="esBroker" defaultChecked={tercero?.esBroker} />
              Broker
            </label>
          </div>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className={claseEtiqueta}>RFC</span>
            <input
              type="text"
              name="rfc"
              defaultValue={tercero?.rfc ?? ""}
              placeholder="opcional"
              className={`${claseCampo} uppercase`}
            />
          </label>
          <label className="space-y-1">
            <span className={claseEtiqueta}>Correo</span>
            <input
              type="email"
              name="email"
              defaultValue={tercero?.email ?? ""}
              placeholder="opcional"
              className={claseCampo}
            />
          </label>
          <label className="space-y-1">
            <span className={claseEtiqueta}>Teléfono</span>
            <input
              type="text"
              name="telefono"
              defaultValue={tercero?.telefono ?? ""}
              placeholder="opcional"
              className={claseCampo}
            />
          </label>
        </div>

        <div className="flex items-center gap-3">
          <BotonGuardar
            texto={tercero ? "Guardar" : "Crear tercero"}
            textoEnCurso={tercero ? "Guardando…" : "Creando…"}
          />
          {resultado && !resultado.ok && (
            <span className="text-nota text-destructive">{resultado.mensaje}</span>
          )}
        </div>
      </form>
    </Dialogo>
  );
}
