"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { crearProyectoNuevo } from "@/app/actions/proyectos-nuevos";
import { Boton } from "@/components/ui/boton";
import { CAMPOS_FICHA, GRUPOS_FICHA, type DefinicionDeCampo, type GrupoDeFicha } from "@/lib/proyectos-nuevos/ficha";
import { DESCRIPCION_ESTATUS, ESTATUS_DE_ALTA, ETIQUETA_ESTATUS, OPCIONES_TIPO_PROYECTO } from "@/lib/proyectos-nuevos/pipeline";

export const claseCampo = "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";
export const claseEtiqueta = "block text-micro uppercase tracking-[.08em] text-muted-foreground";

function Enviar() {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={pending}>
      {pending ? "Creando…" : "Crear proyecto"}
    </Boton>
  );
}

export function CampoDeFicha({ definicion, nombre, valorInicial }: { definicion: DefinicionDeCampo; nombre: string; valorInicial?: string }) {
  const id = `campo-${nombre}`;
  const unidad = definicion.unidad ? ` (${definicion.unidad})` : "";
  if (definicion.tipo === "opcion") {
    return (
      <label htmlFor={id} className="block space-y-1">
        <span className={claseEtiqueta}>{definicion.etiqueta}</span>
        <select id={id} name={nombre} className={claseCampo} defaultValue={valorInicial ?? ""}>
          <option value="">—</option>
          {definicion.opciones?.map((o) => (
            <option key={o} value={o}>
              {o === "aportacion" ? "Aportación" : o === "coinversion" ? "Coinversión" : o[0]!.toUpperCase() + o.slice(1)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const largo = definicion.campo === "socios" || definicion.campo === "notas";
  return (
    <label htmlFor={id} className={`block space-y-1${largo ? " sm:col-span-2" : ""}`}>
      <span className={claseEtiqueta}>
        {definicion.etiqueta}
        {unidad}
      </span>
      {largo ? (
        <textarea id={id} name={nombre} rows={2} defaultValue={valorInicial} className={`${claseCampo} py-1.5`} />
      ) : (
        <input
          id={id}
          name={nombre}
          type={definicion.tipo === "fecha" ? "date" : "text"}
          inputMode={definicion.tipo === "texto" ? undefined : "decimal"}
          defaultValue={valorInicial}
          className={claseCampo}
        />
      )}
    </label>
  );
}

const ORDEN_GRUPOS: readonly GrupoDeFicha[] = ["ubicacion", "producto", "dinero", "fechas", "equipo"];

export function FormularioNuevoProyecto() {
  const [estado, accion] = useActionState(crearProyectoNuevo, null);
  const [estatus, setEstatus] = useState<(typeof ESTATUS_DE_ALTA)[number]>("prospecto");
  const [conFicha, setConFicha] = useState(false);

  return (
    <form action={accion} className="space-y-6 rounded-card border bg-card p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1 sm:col-span-2">
          <span className={claseEtiqueta}>Nombre del proyecto</span>
          <input name="nombre" required maxLength={120} className={claseCampo} placeholder="Ej. Torre Lomas Altas" />
        </label>
        <label className="block space-y-1">
          <span className={claseEtiqueta}>Tipo</span>
          <select name="tipo" className={claseCampo} defaultValue="residencial">
            {OPCIONES_TIPO_PROYECTO.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.etiqueta}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className={claseEtiqueta}>Ubicación (resumen)</span>
          <input name="ubicacion" maxLength={300} className={claseCampo} placeholder="Ej. Huixquilucan, Edo. Méx." />
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className={claseEtiqueta}>¿Cómo entra?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {ESTATUS_DE_ALTA.map((e) => (
            <label
              key={e}
              className={`flex cursor-pointer gap-3 rounded-[6px] border p-3 ${estatus === e ? "border-primary/50 bg-primary/5" : "bg-elevated"}`}
            >
              <input type="radio" name="estatus" value={e} checked={estatus === e} onChange={() => setEstatus(e)} className="mt-1" />
              <span>
                <span className="block font-medium">{ETIQUETA_ESTATUS[e]}</span>
                <span className="block text-nota text-muted-foreground">{DESCRIPCION_ESTATUS[e]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="block space-y-1">
        <span className={claseEtiqueta}>Nota (opcional)</span>
        <textarea
          name="motivo"
          rows={2}
          maxLength={1000}
          className={`${claseCampo} py-1.5`}
          placeholder={estatus === "prospecto" ? "Ej. Terreno que ofreció el broker; precio por confirmar." : "Ej. Arranca con la compra del terreno."}
        />
      </label>

      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setConFicha((v) => !v)}
          aria-expanded={conFicha}
          className="text-nota font-medium text-primary underline underline-offset-2 hover:no-underline"
        >
          {conFicha ? "Ocultar ficha" : "Llenar la ficha a mano ahora (opcional)"}
        </button>
        {conFicha &&
          ORDEN_GRUPOS.map((grupo) => (
            <fieldset key={grupo} className="space-y-2">
              <legend className="text-dato font-semibold">{GRUPOS_FICHA[grupo]}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {CAMPOS_FICHA.filter((c) => c.grupo === grupo).map((c) => (
                  <CampoDeFicha key={c.campo} definicion={c} nombre={`ficha_${c.campo}`} />
                ))}
              </div>
            </fieldset>
          ))}
      </div>

      {estado && !estado.ok && (
        <p role="alert" className="text-nota text-destructive">
          {estado.mensaje}
        </p>
      )}
      <div className="flex justify-end">
        <Enviar />
      </div>
    </form>
  );
}
