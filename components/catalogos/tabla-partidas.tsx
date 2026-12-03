"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Boton } from "@/components/ui/boton";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { FormaAccion } from "@/components/ui/forma-accion";
import { etiquetaNaturaleza } from "@/lib/etiquetas";
import { cambiarEstatusPartida } from "@/app/actions/catalogos";
import type { Partida } from "@/lib/queries/catalogos";
import { DialogoPartida } from "./dialogo-partida";

export function TablaPartidas({ partidas }: { partidas: readonly Partida[] }) {
  const [crearAbierto, setCrearAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const editando = partidas.find((p) => p.id === editandoId);

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Boton onClick={() => setCrearAbierto(true)}>Nueva partida</Boton>
      </div>

      <Tabla className="min-w-[640px]">
        <EncabezadoTabla>
          <tr className="whitespace-nowrap border-b">
            <Th>Código</Th>
            <Th>Nombre</Th>
            <Th>Naturaleza</Th>
            <Th>Estatus</Th>
            <Th className="text-right">Acciones</Th>
          </tr>
        </EncabezadoTabla>

        <CuerpoTabla>
          {partidas.map((p) => (
            <tr key={p.id} className="whitespace-nowrap">
              <Td className="text-muted-foreground">{p.codigo}</Td>
              <Td className="font-medium">{p.nombre}</Td>
              <Td>{etiquetaNaturaleza(p.naturaleza)}</Td>
              <Td>
                <Badge
                  texto={p.activo ? "Activa" : "Inactiva"}
                  variante={p.activo ? "vendida" : "disponible"}
                />
              </Td>
              <Td className="text-right">
                <div className="flex items-center justify-end gap-2">
                  <Boton
                    type="button"
                    variante="fantasma"
                    onClick={() => setEditandoId(p.id)}
                  >
                    Editar
                  </Boton>
                  <FormaAccion
                    accion={cambiarEstatusPartida}
                    campos={{ partidaId: p.id, activo: (!p.activo).toString() }}
                    etiqueta={p.activo ? "Desactivar" : "Reactivar"}
                    etiquetaEnCurso={p.activo ? "Desactivando…" : "Reactivando…"}
                    variante="fantasma"
                    className="inline-block"
                  />
                </div>
              </Td>
            </tr>
          ))}
        </CuerpoTabla>
      </Tabla>

      <DialogoPartida abierto={crearAbierto} onCerrar={() => setCrearAbierto(false)} />

      {editando && (
        <DialogoPartida
          abierto
          onCerrar={() => setEditandoId(null)}
          partida={editando}
        />
      )}
    </div>
  );
}
