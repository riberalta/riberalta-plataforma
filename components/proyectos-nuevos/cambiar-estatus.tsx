"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { cambiarEstatusProyecto } from "@/app/actions/proyectos-nuevos";
import { Boton } from "@/components/ui/boton";
import { ESTATUS_PIPELINE, ETIQUETA_ESTATUS, type EstatusPipeline } from "@/lib/proyectos-nuevos/pipeline";
import { claseCampo, claseEtiqueta } from "./formulario-nuevo-proyecto";

function Enviar() {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" variante="secundario" disabled={pending}>
      {pending ? "Guardando…" : "Cambiar"}
    </Boton>
  );
}

/** Prospecto · En pausa · Descartado (con motivo) · Activo. Solo owner/admin. */
export function CambiarEstatus({ proyectoId, actual }: { proyectoId: string; actual: EstatusPipeline }) {
  const [estado, accion] = useActionState(cambiarEstatusProyecto, null);
  const opciones = ESTATUS_PIPELINE.filter((e) => e !== actual);
  const [a, setA] = useState<EstatusPipeline>(opciones[0]!);

  return (
    <form action={accion} className="flex flex-col gap-2 rounded-card border bg-card p-3 sm:w-[22rem]">
      <input type="hidden" name="proyectoId" value={proyectoId} />
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <label className="block space-y-1">
          <span className={claseEtiqueta}>Mover a</span>
          <select name="estatus" value={a} onChange={(e) => setA(e.target.value as EstatusPipeline)} className={claseCampo}>
            {opciones.map((e) => (
              <option key={e} value={e}>
                {actual === "descartado" && e !== "descartado" ? `${ETIQUETA_ESTATUS[e]} (revivir)` : ETIQUETA_ESTATUS[e]}
              </option>
            ))}
          </select>
        </label>
        <Enviar />
      </div>
      <label className="block space-y-1">
        <span className={claseEtiqueta}>{a === "descartado" ? "Por qué se descarta (obligatorio)" : "Motivo (opcional)"}</span>
        <input name="motivo" maxLength={1000} required={a === "descartado"} className={claseCampo} />
      </label>
      {estado && (
        <p role={estado.ok ? "status" : "alert"} className={`text-nota ${estado.ok ? "text-success" : "text-destructive"}`}>
          {estado.mensaje}
        </p>
      )}
    </form>
  );
}
