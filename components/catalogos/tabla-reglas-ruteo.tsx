"use client";

import { useState } from "react";
import { Boton } from "@/components/ui/boton";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { FormaAccion } from "@/components/ui/forma-accion";
import { GUION } from "@/lib/formato";
import { eliminarReglaRuteoAction } from "@/app/actions/catalogos";
import type { ReglaDeRuteo } from "@/lib/queries/catalogos";
import { DialogoReglaRuteo } from "./dialogo-regla-ruteo";

export function TablaReglasRuteo({
  reglas,
  perfiles,
}: {
  reglas: readonly ReglaDeRuteo[];
  perfiles: readonly { id: string; nombre: string }[];
}) {
  const [crearAbierto, setCrearAbierto] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-nota text-muted-foreground">
          Separa capital y traspasos del gasto operativo durante la ingesta —
          task 013 §2 Decisión 4.
        </p>
        <Boton onClick={() => setCrearAbierto(true)} disabled={perfiles.length === 0}>
          Nueva regla
        </Boton>
      </div>

      {reglas.length === 0 ? (
        <div className="rounded-card border border-dashed bg-card p-6 text-center">
          <p className="text-nota text-muted-foreground">
            Todavía no hay reglas de ruteo capturadas.
          </p>
        </div>
      ) : (
        <Tabla className="min-w-[820px]">
          <EncabezadoTabla>
            <tr className="whitespace-nowrap border-b">
              <Th>Perfil</Th>
              <Th>Hoja</Th>
              <Th>Columna</Th>
              <Th>Valor</Th>
              <Th>Destino</Th>
              <Th>Nota</Th>
              <Th className="text-right">Acciones</Th>
            </tr>
          </EncabezadoTabla>

          <CuerpoTabla>
            {reglas.map((r) => (
              <tr key={r.id} className="whitespace-nowrap">
                <Td className="text-muted-foreground">{r.perfilNombre}</Td>
                <Td>{r.hoja}</Td>
                <Td>{r.columna}</Td>
                <Td className="font-medium">{r.valorNorm}</Td>
                <Td className="text-muted-foreground">{r.destino}</Td>
                <Td className="text-muted-foreground">{r.nota ?? GUION}</Td>
                <Td className="text-right">
                  <FormaAccion
                    accion={eliminarReglaRuteoAction}
                    campos={{ reglaId: r.id }}
                    etiqueta="Eliminar"
                    etiquetaEnCurso="Eliminando…"
                    variante="fantasma"
                    className="inline-block"
                  />
                </Td>
              </tr>
            ))}
          </CuerpoTabla>
        </Tabla>
      )}

      <DialogoReglaRuteo
        abierto={crearAbierto}
        onCerrar={() => setCrearAbierto(false)}
        perfiles={perfiles}
      />
    </div>
  );
}
