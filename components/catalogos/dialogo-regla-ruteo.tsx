"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { Dialogo } from "@/components/ui/dialogo";
import { Boton } from "@/components/ui/boton";
import { crearReglaRuteoAction, type ResultadoCatalogos } from "@/app/actions/catalogos";

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";
const claseEtiqueta =
  "block text-micro uppercase tracking-[.08em] text-muted-foreground";

function BotonCrear() {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={pending}>
      {pending ? "Creando…" : "Crear regla"}
    </Boton>
  );
}

/**
 * Una regla de ruteo — task 013 §2 Decisión 4. Separa capital y traspasos
 * del gasto operativo durante la ingesta: "si la hoja X, columna Y, dice
 * exactamente Z, esto va a `destino`", verificada contra el `valor_norm` que
 * la base calcula con `canonico.norm()`.
 */
export function DialogoReglaRuteo({
  abierto,
  onCerrar,
  perfiles,
}: {
  abierto: boolean;
  onCerrar: () => void;
  perfiles: readonly { id: string; nombre: string }[];
}) {
  const [resultado, accion] = useActionState<ResultadoCatalogos | null, FormData>(
    crearReglaRuteoAction,
    null,
  );

  useEffect(() => {
    if (resultado?.ok) onCerrar();
  }, [resultado, onCerrar]);

  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} titulo="Nueva regla de ruteo">
      <form action={accion} className="space-y-3">
        <label className="block space-y-1">
          <span className={claseEtiqueta}>Perfil</span>
          <select name="perfilId" required defaultValue="" className={claseCampo}>
            <option value="" disabled>
              Elegir perfil…
            </option>
            {perfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className={claseEtiqueta}>Hoja</span>
            <input type="text" name="hoja" required className={claseCampo} />
          </label>
          <label className="space-y-1">
            <span className={claseEtiqueta}>Columna</span>
            <input type="text" name="columna" required className={claseCampo} />
          </label>
        </div>

        <label className="block space-y-1">
          <span className={claseEtiqueta}>Valor exacto</span>
          <input
            type="text"
            name="valor"
            required
            placeholder='Ej. "Aportación de capital"'
            className={claseCampo}
          />
        </label>

        <label className="block space-y-1">
          <span className={claseEtiqueta}>Destino</span>
          <input
            type="text"
            name="destino"
            required
            placeholder="canonico.movimientos_capital"
            className={claseCampo}
          />
        </label>

        <label className="block space-y-1">
          <span className={claseEtiqueta}>Nota</span>
          <input type="text" name="nota" placeholder="opcional" className={claseCampo} />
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
