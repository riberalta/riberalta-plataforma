"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { Dialogo } from "@/components/ui/dialogo";
import { Boton } from "@/components/ui/boton";
import {
  crearAliasAction,
  reasignarAliasAction,
  type ResultadoCatalogos,
} from "@/app/actions/catalogos";
import type { Cuenta } from "@/lib/queries/catalogos";

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";

function BotonAgregar() {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={pending}>
      {pending ? "Agregando…" : "Agregar"}
    </Boton>
  );
}

function FormularioReasignar({
  aliasId,
  cuentaActualId,
  cuentas,
}: {
  aliasId: string;
  cuentaActualId: string;
  cuentas: readonly { id: string; nombre: string }[];
}) {
  const [resultado, ejecutar] = useActionState<ResultadoCatalogos | null, FormData>(
    reasignarAliasAction,
    null,
  );
  const opciones = cuentas.filter((c) => c.id !== cuentaActualId);
  if (opciones.length === 0) return null;

  return (
    <form action={ejecutar} className="flex items-center gap-2">
      <input type="hidden" name="aliasId" value={aliasId} />
      <select
        name="nuevaCuentaId"
        required
        defaultValue=""
        className="min-h-8 rounded-[6px] border bg-elevated px-2 text-micro text-foreground"
      >
        <option value="" disabled>
          Mover a…
        </option>
        {opciones.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre}
          </option>
        ))}
      </select>
      <Boton type="submit" variante="fantasma">
        Mover
      </Boton>
      {resultado && !resultado.ok && (
        <span className="text-micro text-destructive">{resultado.mensaje}</span>
      )}
    </form>
  );
}

/**
 * Los alias de una cuenta — task 013 §3, "saldar la deuda de los alias".
 *
 * Reasignar no borra: mueve `cuenta_alias.cuenta_id` a otra cuenta, y a
 * partir de esta pantalla la base es la autoridad (Decisión 3) — el ETL
 * hace *upsert* y nunca reasigna un alias existente, así que lo que se
 * mueva aquí sobrevive a la próxima corrida.
 */
export function DialogoAlias({
  abierto,
  onCerrar,
  cuenta,
  todasLasCuentas,
}: {
  abierto: boolean;
  onCerrar: () => void;
  cuenta: Cuenta;
  todasLasCuentas: readonly Cuenta[];
}) {
  const [resultado, accion] = useActionState<ResultadoCatalogos | null, FormData>(
    crearAliasAction,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (resultado?.ok) formRef.current?.reset();
  }, [resultado]);

  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} titulo={`Alias de ${cuenta.nombre}`}>
      <div className="space-y-4">
        <section className="space-y-2">
          {cuenta.alias.length === 0 ? (
            <p className="text-nota text-muted-foreground">
              Esta cuenta todavía no tiene ningún alias.
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {cuenta.alias.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="text-dato">{a.alias}</span>
                  <FormularioReasignar
                    aliasId={a.id}
                    cuentaActualId={cuenta.id}
                    cuentas={todasLasCuentas}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2 border-t pt-3">
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Agregar un alias
          </p>
          <form ref={formRef} action={accion} className="flex items-center gap-2">
            <input type="hidden" name="cuentaId" value={cuenta.id} />
            <input
              type="text"
              name="alias"
              required
              placeholder='Ej. "Cib 3122"'
              className={claseCampo}
            />
            <BotonAgregar />
          </form>
          {resultado && !resultado.ok && (
            <p className="text-micro text-destructive">{resultado.mensaje}</p>
          )}
        </section>
      </div>
    </Dialogo>
  );
}
