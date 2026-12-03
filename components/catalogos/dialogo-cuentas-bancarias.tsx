"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Badge } from "@/components/ui/badge";
import { Boton } from "@/components/ui/boton";
import { Dialogo } from "@/components/ui/dialogo";
import { FormaAccion } from "@/components/ui/forma-accion";
import { GUION } from "@/lib/formato";
import {
  agregarCuentaBancariaAction,
  cambiarActivaCuentaBancariaAction,
  editarCuentaBancariaAction,
  type ResultadoCatalogos,
} from "@/app/actions/catalogos";
import type { CuentaBancariaDeTercero, Tercero } from "@/lib/queries/catalogos";

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";

function BotonGuardar({ etiqueta, etiquetaEnCurso }: { etiqueta: string; etiquetaEnCurso: string }) {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={pending}>
      {pending ? etiquetaEnCurso : etiqueta}
    </Boton>
  );
}

/** Un renglón editable — mismo patrón de "un solo form reusado para alta y edición" de `DialogoTercero`. */
function FormularioCuentaBancaria({
  terceroId,
  cuenta,
  onListo,
}: {
  terceroId: string;
  cuenta?: CuentaBancariaDeTercero;
  onListo?: () => void;
}) {
  const accion = cuenta ? editarCuentaBancariaAction : agregarCuentaBancariaAction;
  const [resultado, ejecutar] = useActionState<ResultadoCatalogos | null, FormData>(accion, null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (resultado?.ok) {
      formRef.current?.reset();
      onListo?.();
    }
    // `onListo` viene de un `useState` del padre — no es estable entre
    // renders, y meterla aquí dispararía el efecto de más. Solo importa
    // reaccionar cuando cambia el resultado de la acción.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultado]);

  return (
    <form ref={formRef} action={ejecutar} className="grid grid-cols-2 gap-2">
      <input type="hidden" name="terceroId" value={terceroId} />
      {cuenta && <input type="hidden" name="cuentaBancariaId" value={cuenta.id} />}
      <input
        type="text"
        name="banco"
        required
        placeholder="Banco"
        defaultValue={cuenta?.banco}
        className={claseCampo}
      />
      <input
        type="text"
        name="alias"
        placeholder='Alias — ej. "Cuenta de obra"'
        defaultValue={cuenta?.alias ?? ""}
        className={claseCampo}
      />
      <input
        type="text"
        name="clabe"
        placeholder="CLABE"
        defaultValue={cuenta?.clabe ?? ""}
        className={claseCampo}
      />
      <input
        type="text"
        name="numeroCuenta"
        placeholder="Número de cuenta"
        defaultValue={cuenta?.numeroCuenta ?? ""}
        className={claseCampo}
      />
      <input
        type="text"
        name="titular"
        placeholder="Titular (si no es el nombre del proveedor)"
        defaultValue={cuenta?.titular ?? ""}
        className={`${claseCampo} col-span-2`}
      />
      <div className="col-span-2 flex items-center gap-2">
        <BotonGuardar
          etiqueta={cuenta ? "Guardar" : "Agregar"}
          etiquetaEnCurso={cuenta ? "Guardando…" : "Agregando…"}
        />
        {cuenta && onListo && (
          <Boton type="button" variante="fantasma" onClick={onListo}>
            Cancelar
          </Boton>
        )}
        {resultado && !resultado.ok && (
          <span className="text-micro text-destructive">{resultado.mensaje}</span>
        )}
      </div>
    </form>
  );
}

function RenglonCuentaBancaria({
  terceroId,
  cuenta,
}: {
  terceroId: string;
  cuenta: CuentaBancariaDeTercero;
}) {
  const [editando, setEditando] = useState(false);

  if (editando) {
    return (
      <li className="py-2">
        <FormularioCuentaBancaria
          terceroId={terceroId}
          cuenta={cuenta}
          onListo={() => setEditando(false)}
        />
      </li>
    );
  }

  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-dato">
          {cuenta.banco}
          {cuenta.alias && <span className="text-muted-foreground"> — {cuenta.alias}</span>}
        </p>
        <p className="truncate text-micro text-muted-foreground">
          {cuenta.titular ?? GUION} · CLABE {cuenta.clabe ?? GUION} · Cuenta{" "}
          {cuenta.numeroCuenta ?? GUION}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Badge
          texto={cuenta.activa ? "Activa" : "Inactiva"}
          variante={cuenta.activa ? "vendida" : "disponible"}
        />
        <Boton type="button" variante="fantasma" onClick={() => setEditando(true)}>
          Editar
        </Boton>
        <FormaAccion
          accion={cambiarActivaCuentaBancariaAction}
          campos={{ cuentaBancariaId: cuenta.id, activa: (!cuenta.activa).toString() }}
          etiqueta={cuenta.activa ? "Desactivar" : "Reactivar"}
          etiquetaEnCurso={cuenta.activa ? "Desactivando…" : "Reactivando…"}
          variante="fantasma"
          className="inline-block"
        />
      </div>
    </li>
  );
}

/**
 * Datos bancarios de un proveedor — task 039 Fase 4.
 *
 * Un tercero puede tener más de una cuenta (cambia de banco, o cobra
 * distinto según el tipo de gasto) — mismo argumento que `DialogoAlias` para
 * las cuentas de la organización, pero sin "reasignar": una cuenta bancaria
 * es del proveedor, no algo que se mueva de uno a otro.
 *
 * Solo llega aquí quien ya pasó `requiereRol("owner","admin")` en
 * `/organizacion/catalogos` — la 037 restringe además la lectura y
 * escritura de `terceros_cuentas_bancarias` por RLS al mismo par de roles.
 */
export function DialogoCuentasBancarias({
  abierto,
  onCerrar,
  tercero,
}: {
  abierto: boolean;
  onCerrar: () => void;
  tercero: Tercero;
}) {
  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} titulo={`Datos bancarios — ${tercero.nombre}`}>
      <div className="space-y-4">
        <section className="space-y-1">
          {tercero.cuentasBancarias.length === 0 ? (
            <p className="text-nota text-muted-foreground">
              Este proveedor todavía no tiene ninguna cuenta bancaria registrada.
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {tercero.cuentasBancarias.map((c) => (
                <RenglonCuentaBancaria key={c.id} terceroId={tercero.id} cuenta={c} />
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2 border-t pt-3">
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Agregar una cuenta
          </p>
          <FormularioCuentaBancaria terceroId={tercero.id} />
        </section>
      </div>
    </Dialogo>
  );
}
