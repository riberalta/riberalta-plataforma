"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { Dialogo } from "@/components/ui/dialogo";
import { Boton } from "@/components/ui/boton";
import { crearCuentaAction, type ResultadoCatalogos } from "@/app/actions/catalogos";

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";
const claseEtiqueta =
  "block text-micro uppercase tracking-[.08em] text-muted-foreground";

function BotonCrear() {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={pending}>
      {pending ? "Creando…" : "Crear cuenta"}
    </Boton>
  );
}

export function DialogoCrearCuenta({
  abierto,
  onCerrar,
}: {
  abierto: boolean;
  onCerrar: () => void;
}) {
  const [resultado, accion] = useActionState<ResultadoCatalogos | null, FormData>(
    crearCuentaAction,
    null,
  );

  useEffect(() => {
    if (resultado?.ok) onCerrar();
  }, [resultado, onCerrar]);

  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} titulo="Nueva cuenta">
      <form action={accion} className="space-y-3">
        <label className="block space-y-1">
          <span className={claseEtiqueta}>Nombre</span>
          <input type="text" name="nombre" required className={claseCampo} />
        </label>

        <label className="block space-y-1">
          <span className={claseEtiqueta}>Tipo</span>
          <select name="tipo" defaultValue="bancaria" className={claseCampo}>
            <option value="bancaria">Bancaria</option>
            <option value="efectivo">Efectivo</option>
            <option value="fideicomiso">Fideicomiso</option>
            <option value="terceros">Terceros</option>
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className={claseEtiqueta}>Banco</span>
            <input type="text" name="banco" placeholder="opcional" className={claseCampo} />
          </label>
          <label className="space-y-1">
            <span className={claseEtiqueta}>Últimos dígitos</span>
            <input
              type="text"
              name="ultimosDigitos"
              placeholder="opcional"
              maxLength={4}
              className={claseCampo}
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className={claseEtiqueta}>Moneda</span>
          <input
            type="text"
            name="moneda"
            defaultValue="MXN"
            maxLength={3}
            className={`${claseCampo} uppercase`}
          />
        </label>

        <div className="flex items-center gap-3">
          <BotonCrear />
          {resultado && !resultado.ok && (
            <span className="text-nota text-destructive">{resultado.mensaje}</span>
          )}
        </div>
      </form>
    </Dialogo>
  );
}
