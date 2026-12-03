"use client";

import { useState, useTransition } from "react";
import { promoverCorrida, simularPromocion } from "@/app/actions/ingesta";
import { Alerta } from "@/components/ui/alerta";
import { Boton } from "@/components/ui/boton";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { cn } from "@/lib/cn";
import { formatoMoneda, formatoPorcentaje } from "@/lib/formato";
import type { DeltaPyl, FilaPyl, ResultadoSimulacion } from "@/lib/ingesta/promocion";
import { AsiCambiaLaBase, resumenDeAplicacion } from "@/components/ingesta/confirmacion-documento/asi-cambia-la-base";

type Renglon = {
  etiqueta: string;
  antes: number | null;
  despues: number | null;
  /** Ya restado en el servidor, exacto (`restarDecimales`) — aquí solo se pinta. */
  delta: string | null;
  esPorcentaje?: boolean;
};

function numeroDe(valor: string | null | undefined): number | null {
  if (valor === null || valor === undefined) return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

function renglonesDe(antes: FilaPyl | null, despues: FilaPyl | null, delta: DeltaPyl): Renglon[] {
  return [
    { etiqueta: "Egresos", antes: numeroDe(antes?.egresos_totales), despues: numeroDe(despues?.egresos_totales), delta: delta.egresos_totales },
    { etiqueta: "Utilidad neta", antes: numeroDe(antes?.utilidad_neta), despues: numeroDe(despues?.utilidad_neta), delta: delta.utilidad_neta },
    { etiqueta: "Margen", antes: numeroDe(antes?.margen_pct), despues: numeroDe(despues?.margen_pct), delta: delta.margen_pct, esPorcentaje: true },
    { etiqueta: "Cobrado", antes: numeroDe(antes?.cobrado), despues: numeroDe(despues?.cobrado), delta: delta.cobrado },
    { etiqueta: "Valor del proyecto", antes: numeroDe(antes?.ingresos_totales), despues: numeroDe(despues?.ingresos_totales), delta: delta.ingresos_totales },
  ];
}

function celda(valor: number | null, esPorcentaje?: boolean): string {
  return esPorcentaje ? formatoPorcentaje(valor) : formatoMoneda(valor);
}

/**
 * El delta ya viene restado del servidor (task 034); aquí se decide signo y
 * color leyendo la cadena — quitarle el `-` es texto, no aritmética.
 */
function celdaDelta(delta: string | null, esPorcentaje?: boolean): { texto: string; clase: string } {
  if (delta === null) return { texto: "—", clase: "text-muted-foreground" };
  const negativo = delta.startsWith("-");
  const magnitud = negativo ? delta.slice(1) : delta;
  const esCero = /^0(\.0+)?$/.test(magnitud);
  // `Number()` solo para formatear con `Intl`: la resta ya ocurrió exacta.
  const formateado = esPorcentaje ? formatoPorcentaje(Number(magnitud)) : formatoMoneda(Number(magnitud));
  if (esCero) return { texto: formateado, clase: "text-muted-foreground" };
  const signo = negativo ? "−" : "+";
  const clase = negativo ? "text-destructive" : "text-success";
  return { texto: `${signo}${formateado}`, clase };
}

/**
 * ANTES / DESPUÉS / DELTA — `PanelDeImpacto`, task 010 §"que promover sea una
 * decisión, no un salto de fe", task 022 Fase D.4/D.5.
 *
 * "Ver impacto" corre `ingesta.simular_corrida()`, que promueve de verdad
 * dentro de una transacción que siempre revierte — el número que se ve aquí
 * es el mismo que el dashboard va a mostrar treinta segundos después de
 * confirmar, no una aproximación calculada en el navegador (regla 1 de este
 * proyecto: ningún cálculo financiero lo hace un cliente).
 */
export function PanelDeImpacto({
  proyectoId,
  corridaId,
  bloqueado,
  motivoBloqueo,
  modoDocumento = false,
}: {
  proyectoId: string;
  corridaId: string;
  bloqueado: boolean;
  motivoBloqueo: string | null;
  /** Task 062: lectura de un documento — muestra el diff por destino y pide confirmación explícita. */
  modoDocumento?: boolean;
}) {
  const [pendiente, iniciar] = useTransition();
  const [simulacion, setSimulacion] = useState<ResultadoSimulacion | null>(null);
  const [promovida, setPromovida] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  function verImpacto() {
    setMensaje(null);
    iniciar(async () => {
      const resultado = await simularPromocion(proyectoId, corridaId);
      if (!resultado.ok) {
        setMensaje(resultado.mensaje);
        return;
      }
      setSimulacion(resultado.resultado);
    });
  }

  function confirmar() {
    // Task 062: el diálogo repite en una línea qué se va a hacer.
    if (modoDocumento && simulacion && !window.confirm(`${resumenDeAplicacion(simulacion)}\n\n¿Aplicar a la base?`)) return;
    setMensaje(null);
    iniciar(async () => {
      const resultado = await promoverCorrida(proyectoId, corridaId);
      if (!resultado.ok) {
        setMensaje(resultado.mensaje);
        return;
      }
      setPromovida(true);
    });
  }

  if (promovida) {
    return (
      <div className="rounded-card border border-success/30 bg-success/10 p-4 text-dato text-success">
        {modoDocumento ? "Aplicado. La base ya refleja el documento." : "Promovida. El dashboard ya refleja el cambio."}
      </div>
    );
  }

  return (
    <div className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <h2 className="text-titulo font-semibold">{modoDocumento ? "Así cambia la base" : "Panel de impacto"}</h2>

      {bloqueado && (
        <p className="mt-1 text-nota text-muted-foreground">{motivoBloqueo}</p>
      )}
      {mensaje && <p className="mt-2 text-nota text-destructive">{mensaje}</p>}

      {!simulacion ? (
        <div className="mt-3">
          <Boton disabled={bloqueado || pendiente} title={bloqueado ? (motivoBloqueo ?? undefined) : undefined} onClick={verImpacto}>
            {pendiente ? "Calculando…" : modoDocumento ? "Ver cómo cambia la base" : "Ver impacto"}
          </Boton>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {modoDocumento && <AsiCambiaLaBase simulacion={simulacion} />}
          {modoDocumento && (
            <h3 className="pt-2 text-dato font-semibold">Efecto en el P&amp;L del proyecto</h3>
          )}
          <Tabla>
            <EncabezadoTabla>
              <tr>
                <Th>Métrica</Th>
                <Th className="text-right">Antes</Th>
                <Th className="text-right">Después</Th>
                <Th className="text-right">Delta</Th>
              </tr>
            </EncabezadoTabla>
            <CuerpoTabla>
              {renglonesDe(simulacion.antes, simulacion.despues, simulacion.delta).map((r) => {
                const delta = celdaDelta(r.delta, r.esPorcentaje);
                return (
                  <tr key={r.etiqueta}>
                    <Td>{r.etiqueta}</Td>
                    <Td className="text-right tabular-nums">{celda(r.antes, r.esPorcentaje)}</Td>
                    <Td className="text-right tabular-nums">{celda(r.despues, r.esPorcentaje)}</Td>
                    <Td className={cn("text-right tabular-nums", delta.clase)}>{delta.texto}</Td>
                  </tr>
                );
              })}
            </CuerpoTabla>
          </Tabla>

          {!modoDocumento && (
            <p className="text-nota text-muted-foreground">
              {simulacion.conteos.gastos} gasto(s), {simulacion.conteos.pagos_recibidos} pago(s) por promover.
            </p>
          )}

          {!modoDocumento && simulacion.proveedoresNuevos.length > 0 && (
            <Alerta
              variante="warn"
              titulo={`${simulacion.proveedoresNuevos.length} proveedor${simulacion.proveedoresNuevos.length === 1 ? "" : "es"} nuevo${simulacion.proveedoresNuevos.length === 1 ? "" : "s"} en esta carga`}
              texto={
                <div className="space-y-2">
                  <p>
                    Ninguno de estos nombres coincide con un proveedor ya registrado en
                    el catálogo — al confirmar, se van a dar de alta tal cual. Si alguno
                    es en realidad un proveedor que ya existe con otro nombre,
                    corrígelo en el archivo antes de confirmar.
                  </p>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {simulacion.proveedoresNuevos.map((p) => (
                      <li key={p.id}>{p.nombre}</li>
                    ))}
                  </ul>
                </div>
              }
            />
          )}

          <div className="flex gap-2">
            <Boton disabled={pendiente} onClick={confirmar}>
              {pendiente ? (modoDocumento ? "Aplicando…" : "Promoviendo…") : modoDocumento ? "Sí, es correcto: aplicar" : "Confirmar promoción"}
            </Boton>
            <Boton variante="fantasma" disabled={pendiente} onClick={() => setSimulacion(null)}>
              Cancelar
            </Boton>
          </div>
        </div>
      )}
    </div>
  );
}
