"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Boton } from "@/components/ui/boton";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { FormaAccion } from "@/components/ui/forma-accion";
import { GUION } from "@/lib/formato";
import { cambiarEstatusCuenta } from "@/app/actions/catalogos";
import type { Cuenta } from "@/lib/queries/catalogos";
import { DialogoAlias } from "./dialogo-alias";
import { DialogoCrearCuenta } from "./dialogo-crear-cuenta";

const ETIQUETA_TIPO: Record<string, string> = {
  bancaria: "Bancaria",
  efectivo: "Efectivo",
  fideicomiso: "Fideicomiso",
  terceros: "Terceros",
};

export function TablaCuentas({ cuentas }: { cuentas: readonly Cuenta[] }) {
  const [crearAbierto, setCrearAbierto] = useState(false);
  // Solo el id, no la fila: `revalidatePath()` refresca `cuentas` después de
  // agregar/reasignar un alias, y este componente vuelve a renderizar con
  // props nuevas — pero si `gestionando` guardara la fila entera, seguiría
  // apuntando a la foto de cuando se abrió el diálogo. Buscarla de nuevo en
  // cada render es lo que hace que el diálogo se vea al día sin cerrarlo.
  const [gestionandoId, setGestionandoId] = useState<string | null>(null);
  const gestionando = cuentas.find((c) => c.id === gestionandoId) ?? null;

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Boton onClick={() => setCrearAbierto(true)}>Nueva cuenta</Boton>
      </div>

      <Tabla className="min-w-[860px]">
        <EncabezadoTabla>
          <tr className="whitespace-nowrap border-b">
            <Th>Nombre</Th>
            <Th>Tipo</Th>
            <Th>Banco</Th>
            <Th>Últimos dígitos</Th>
            <Th>Moneda</Th>
            <Th>Estatus</Th>
            <Th>Alias</Th>
            <Th className="text-right">Acciones</Th>
          </tr>
        </EncabezadoTabla>

        <CuerpoTabla>
          {cuentas.map((c) => (
            <tr key={c.id} className="whitespace-nowrap">
              <Td className="font-medium">{c.nombre}</Td>
              <Td>{ETIQUETA_TIPO[c.tipo] ?? c.tipo}</Td>
              <Td className="text-muted-foreground">{c.banco ?? GUION}</Td>
              <Td className="num text-muted-foreground">{c.ultimosDigitos ?? GUION}</Td>
              <Td>{c.moneda}</Td>
              <Td>
                <Badge
                  texto={c.activo ? "Activa" : "Inactiva"}
                  variante={c.activo ? "vendida" : "disponible"}
                />
              </Td>
              <Td>
                <button
                  type="button"
                  onClick={() => setGestionandoId(c.id)}
                  className="text-primary underline-offset-2 hover:underline"
                >
                  {c.alias.length === 0 ? "Sin alias" : `${c.alias.length} alias`}
                </button>
              </Td>
              <Td className="text-right">
                <FormaAccion
                  accion={cambiarEstatusCuenta}
                  campos={{ cuentaId: c.id, activo: (!c.activo).toString() }}
                  etiqueta={c.activo ? "Desactivar" : "Reactivar"}
                  etiquetaEnCurso={c.activo ? "Desactivando…" : "Reactivando…"}
                  variante="fantasma"
                  className="inline-block"
                />
              </Td>
            </tr>
          ))}
        </CuerpoTabla>
      </Tabla>

      <DialogoCrearCuenta abierto={crearAbierto} onCerrar={() => setCrearAbierto(false)} />

      {gestionando && (
        <DialogoAlias
          abierto
          onCerrar={() => setGestionandoId(null)}
          cuenta={gestionando}
          todasLasCuentas={cuentas}
        />
      )}
    </div>
  );
}
