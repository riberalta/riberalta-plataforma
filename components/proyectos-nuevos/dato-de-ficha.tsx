"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { guardarDatoDeFicha } from "@/app/actions/proyectos-nuevos";
import { Boton } from "@/components/ui/boton";
import { mostrarValor, type DefinicionDeCampo } from "@/lib/proyectos-nuevos/ficha";
import type { DatoVigente } from "@/lib/queries/proyectos-nuevos";
import { CampoDeFicha } from "./formulario-nuevo-proyecto";

function Guardar() {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={pending}>
      {pending ? "Guardando…" : "Guardar"}
    </Boton>
  );
}

/** Un renglón de la ficha: valor, de dónde salió y, para quien edita, corregirlo a mano. */
export function DatoDeFicha({
  proyectoId,
  definicion,
  dato,
  edita,
}: {
  proyectoId: string;
  definicion: DefinicionDeCampo;
  dato: DatoVigente | null;
  edita: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [estado, accion] = useActionState(
    async (previo: Awaited<ReturnType<typeof guardarDatoDeFicha>> | null, datos: FormData) => {
      const resultado = await guardarDatoDeFicha(previo, datos);
      if (resultado.ok) setAbierto(false);
      return resultado;
    },
    null,
  );

  return (
    <div className="grid gap-1 px-4 py-2.5 sm:grid-cols-[14rem_minmax(0,1fr)_auto] sm:items-start sm:gap-4">
      <dt className="text-nota text-muted-foreground">{definicion.etiqueta}</dt>
      <dd className="min-w-0">
        <p className={dato ? "font-medium" : "text-muted-foreground"}>{dato ? mostrarValor(definicion.campo, dato.valor) : "—"}</p>
        {dato && (
          <p className="text-micro text-muted-foreground">
            {dato.origen === "documento" && dato.documentoId ? (
              <>
                <a
                  href={`/proyectos/${proyectoId}/documento/${dato.documentoId}?ver=1`}
                  className="underline underline-offset-2 hover:no-underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  {dato.nombreArchivo ?? "documento"}
                </a>
                {dato.pagina ? `, p. ${dato.pagina}` : ""}
                {dato.cita ? ` — «${dato.cita}»` : ""}
              </>
            ) : dato.documentoId ? (
              <>Captura manual, revisada contra {dato.nombreArchivo ?? "un documento"}</>
            ) : (
              "Captura manual"
            )}
          </p>
        )}
        {abierto && (
          <form action={accion} className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <input type="hidden" name="proyectoId" value={proyectoId} />
            <input type="hidden" name="campo" value={definicion.campo} />
            <CampoDeFicha definicion={definicion} nombre="valor" valorInicial={dato?.valor ?? undefined} />
            <div className="flex gap-2">
              <Guardar />
              {dato && (
                <Boton type="submit" name="borrar" value="si" variante="fantasma" formNoValidate>
                  Borrar
                </Boton>
              )}
            </div>
            {estado && !estado.ok && (
              <p role="alert" className="text-nota text-destructive sm:col-span-2">
                {estado.mensaje}
              </p>
            )}
          </form>
        )}
      </dd>
      {edita && (
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          className="justify-self-start text-nota text-primary underline underline-offset-2 hover:no-underline sm:justify-self-end"
        >
          {abierto ? "Cancelar" : dato ? "Corregir" : "Agregar"}
        </button>
      )}
    </div>
  );
}
