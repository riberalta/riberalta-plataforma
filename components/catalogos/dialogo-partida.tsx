"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { Dialogo } from "@/components/ui/dialogo";
import { Boton } from "@/components/ui/boton";
import { etiquetaNaturaleza } from "@/lib/etiquetas";
import {
  crearPartidaAction,
  editarPartidaAction,
  type ResultadoCatalogos,
} from "@/app/actions/catalogos";
import type { Partida } from "@/lib/queries/catalogos";

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";
const claseEtiqueta =
  "block text-micro uppercase tracking-[.08em] text-muted-foreground";

const NATURALEZAS = [
  "terreno",
  "costo_duro",
  "costo_blando",
  "comercializacion",
  "financiamiento",
  "operacion",
  "otro",
] as const;

function BotonGuardar({ texto, textoEnCurso }: { texto: string; textoEnCurso: string }) {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={pending}>
      {pending ? textoEnCurso : texto}
    </Boton>
  );
}

/** Crea una partida nueva, o edita una existente — mismo diálogo, la diferencia es `partida`. */
export function DialogoPartida({
  abierto,
  onCerrar,
  partida,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** `undefined` = crear. Con valor = editar esa partida. */
  partida?: Partida;
}) {
  const accionReal = partida ? editarPartidaAction : crearPartidaAction;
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
      titulo={partida ? `Editar "${partida.nombre}"` : "Nueva partida"}
    >
      <form action={accion} className="space-y-3">
        {partida && <input type="hidden" name="partidaId" value={partida.id} />}

        <label className="block space-y-1">
          <span className={claseEtiqueta}>Nombre</span>
          <input
            type="text"
            name="nombre"
            required
            defaultValue={partida?.nombre}
            className={claseCampo}
          />
        </label>

        <label className="block space-y-1">
          <span className={claseEtiqueta}>Naturaleza</span>
          <select
            name="naturaleza"
            defaultValue={partida?.naturaleza ?? "otro"}
            className={claseCampo}
          >
            {NATURALEZAS.map((n) => (
              <option key={n} value={n}>
                {etiquetaNaturaleza(n)}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-3">
          <BotonGuardar
            texto={partida ? "Guardar" : "Crear partida"}
            textoEnCurso={partida ? "Guardando…" : "Creando…"}
          />
          {resultado && !resultado.ok && (
            <span className="text-nota text-destructive">{resultado.mensaje}</span>
          )}
        </div>
      </form>
    </Dialogo>
  );
}
