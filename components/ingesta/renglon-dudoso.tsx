"use client";

import { useState, useTransition, type FormEvent } from "react";
import {
  aprobarRenglon,
  corregirRenglon,
  descartarRenglon,
} from "@/app/actions/ingesta";
import { Boton } from "@/components/ui/boton";
import {
  CANALES_DE_VENTA,
  CONCEPTOS_DE_COBRO,
  FORMAS_DE_PAGO,
} from "@/lib/ingesta/edicion-renglon";
import type { RenglonIngesta } from "@/lib/queries/ingesta";

function textoDe(valor: unknown): string {
  return typeof valor === "string" ? valor : "";
}

function referenciaNombreDe(valor: unknown): string {
  if (valor && typeof valor === "object" && "nombre" in valor) {
    return textoDe((valor as { nombre: unknown }).nombre);
  }
  return "";
}

/** Un renglón que un humano tiene que revisar — `RenglonDudoso`, task 010 §2, task 022 D.2/D.3. */
export function RenglonDudoso({
  proyectoId,
  corridaId,
  renglon,
  puedeOperar,
}: {
  proyectoId: string;
  corridaId: string;
  renglon: RenglonIngesta;
  puedeOperar: boolean;
}) {
  const [editando, setEditando] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const [mensaje, setMensaje] = useState<string | null>(null);

  // `renglon.propuesta` nunca es `null` (la columna es `not null`), pero un
  // renglón incompleto llega con `{}` — un objeto vacío es verdadero en
  // JavaScript, así que "hay propuesta de verdad" se decide contando llaves,
  // no con la verdad del objeto.
  const hayPropuesta = Object.keys(renglon.propuesta).length > 0;
  const p = hayPropuesta ? renglon.propuesta : null;
  const esGasto = renglon.destino === "canonico.gastos";
  const esPago = renglon.destino === "canonico.pagos_recibidos";

  function accion(nombre: string, fn: () => Promise<{ ok: boolean; mensaje?: string }>) {
    iniciar(async () => {
      const resultado = await fn();
      setMensaje(resultado.ok ? null : (resultado.mensaje ?? `No se pudo ${nombre}.`));
      if (resultado.ok) setEditando(false);
    });
  }

  function alGuardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    accion("guardar la corrección", () =>
      corregirRenglon(proyectoId, corridaId, renglon.id, renglon.destino, datos),
    );
  }

  return (
    <div className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="text-nota text-muted-foreground">
          {renglon.hoja ?? "—"} · fila {renglon.fila ?? "—"}
          {renglon.businessKey && ` · ${renglon.businessKey}`}
        </div>
        {renglon.motivoDuda && (
          <span className="rounded-[6px] border border-warning/30 bg-warning/12 px-2 py-0.5 text-nota text-warning">
            {renglon.motivoDuda}
          </span>
        )}
      </div>

      {mensaje && <p className="mt-2 text-nota text-destructive">{mensaje}</p>}

      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="mb-1 text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
            Como llegó
          </h3>
          <dl className="space-y-1 text-nota">
            {Object.entries(renglon.crudo).map(([clave, valor]) => (
              <div key={clave} className="flex justify-between gap-2">
                <dt className="text-muted-foreground">{clave}</dt>
                <dd className="text-right">{valor === null || valor === "" ? "—" : String(valor)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div>
          <h3 className="mb-1 text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
            Propuesta
          </h3>
          {editando ? (
            <form onSubmit={alGuardar} className="space-y-2">
              {esGasto && (
                <>
                  <CampoTexto etiqueta="Concepto" nombre="concepto" valorInicial={textoDe(p?.concepto)} />
                  <CampoTexto etiqueta="Monto" nombre="monto" tipo="number" paso="0.01" valorInicial={textoDe(p?.monto)} />
                  <CampoTexto etiqueta="Fecha" nombre="fecha" tipo="date" valorInicial={textoDe(p?.fecha)} />
                  <CampoSelector etiqueta="Forma de pago" nombre="formaPago" opciones={FORMAS_DE_PAGO} valorInicial={textoDe(p?.formaPago)} />
                  <CampoTexto etiqueta="Folio" nombre="folio" valorInicial={textoDe(p?.folio)} />
                  <CampoTexto etiqueta="Partida" nombre="partidaNombre" valorInicial={referenciaNombreDe(p?.partida)} requerido />
                  <CampoTexto etiqueta="Beneficiario" nombre="beneficiarioNombre" valorInicial={referenciaNombreDe(p?.beneficiario)} />
                  <CampoTexto etiqueta="Cuenta" nombre="cuentaNombre" valorInicial={referenciaNombreDe(p?.cuenta)} />
                </>
              )}
              {esPago && (
                <>
                  <CampoSelector etiqueta="Concepto" nombre="concepto" opciones={CONCEPTOS_DE_COBRO} valorInicial={textoDe(p?.concepto)} requerido />
                  <CampoTexto etiqueta="Monto" nombre="monto" tipo="number" paso="0.01" valorInicial={textoDe(p?.monto)} />
                  <CampoTexto etiqueta="Fecha recibido" nombre="fechaRecibido" tipo="date" valorInicial={textoDe(p?.fechaRecibido)} />
                  <CampoSelector etiqueta="Forma de pago" nombre="formaPago" opciones={FORMAS_DE_PAGO} valorInicial={textoDe(p?.formaPago)} />
                  <CampoSelector etiqueta="Canal" nombre="canal" opciones={CANALES_DE_VENTA} valorInicial={textoDe(p?.canal)} />
                  <CampoTexto etiqueta="Cliente" nombre="clienteNombre" valorInicial={referenciaNombreDe(p?.cliente)} />
                  <CampoTexto etiqueta="Nota" nombre="nota" valorInicial={textoDe(p?.nota)} />
                  <CampoTexto etiqueta="Cuenta" nombre="cuentaNombre" valorInicial={referenciaNombreDe(p?.cuenta)} />
                </>
              )}
              {!esGasto && !esPago && (
                <p className="text-nota text-muted-foreground">
                  Este destino ({renglon.destino}) no se puede corregir desde esta pantalla todavía.
                </p>
              )}
              <div className="flex gap-2 pt-1">
                <Boton type="submit" disabled={pendiente}>
                  Guardar corrección
                </Boton>
                <Boton variante="fantasma" type="button" disabled={pendiente} onClick={() => setEditando(false)}>
                  Cancelar
                </Boton>
              </div>
            </form>
          ) : p ? (
            <dl className="space-y-1 text-nota">
              {Object.entries(p).map(([clave, valor]) => (
                <div key={clave} className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{clave}</dt>
                  <dd className="text-right">
                    {valor === null || valor === ""
                      ? "—"
                      : typeof valor === "object"
                        ? referenciaNombreDe(valor) || "—"
                        : String(valor)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-nota text-muted-foreground">
              No hay propuesta — falta corregirlo a mano antes de poder aprobarlo.
            </p>
          )}
        </div>
      </div>

      {!editando && puedeOperar && (
        <div className="mt-3 flex gap-2 border-t pt-3">
          {p && (
            <Boton
              disabled={pendiente}
              onClick={() => accion("aprobar", () => aprobarRenglon(proyectoId, corridaId, renglon.id))}
            >
              Aprobar
            </Boton>
          )}
          <Boton variante="secundario" disabled={pendiente} onClick={() => setEditando(true)}>
            Corregir
          </Boton>
          <Boton
            variante="fantasma"
            className="text-destructive"
            disabled={pendiente}
            onClick={() => accion("descartar", () => descartarRenglon(proyectoId, corridaId, renglon.id))}
          >
            Descartar
          </Boton>
        </div>
      )}
    </div>
  );
}

function CampoTexto({
  etiqueta,
  nombre,
  valorInicial,
  tipo = "text",
  paso,
  requerido = false,
}: {
  etiqueta: string;
  nombre: string;
  valorInicial: string;
  tipo?: string;
  paso?: string;
  requerido?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-nota text-muted-foreground">{etiqueta}</span>
      <input
        name={nombre}
        type={tipo}
        step={paso}
        defaultValue={valorInicial}
        required={requerido}
        className="w-full rounded-[6px] border border-input bg-background px-2 py-1 text-dato"
      />
    </label>
  );
}

function CampoSelector({
  etiqueta,
  nombre,
  opciones,
  valorInicial,
  requerido = false,
}: {
  etiqueta: string;
  nombre: string;
  opciones: readonly string[];
  valorInicial: string;
  requerido?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-nota text-muted-foreground">{etiqueta}</span>
      <select
        name={nombre}
        defaultValue={valorInicial}
        required={requerido}
        className="w-full rounded-[6px] border border-input bg-background px-2 py-1 text-dato"
      >
        {!requerido && <option value="">—</option>}
        {opciones.map((opcion) => (
          <option key={opcion} value={opcion}>
            {opcion}
          </option>
        ))}
      </select>
    </label>
  );
}
