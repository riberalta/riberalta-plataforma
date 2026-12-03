"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Boton } from "@/components/ui/boton";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { cambiarEstatusUsuario } from "@/app/actions/equipo";
import type { UsuarioDeOrganizacion } from "@/lib/queries/tenancy";
import { DialogoInvitar } from "./dialogo-invitar";
import { DialogoProyectos } from "./dialogo-proyectos";
import { FormaAccion } from "@/components/ui/forma-accion";

type Proyecto = { id: string; nombre: string };

const ETIQUETA_ROL: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Usuario",
  viewer: "Viewer",
  agente: "Agente",
};

/** ¿Este rol alcanza todo el tenant sin fila de `proyecto_acceso`? Ver `alcanzaTodoElTenant()`. */
function alcanzaTodoElTenant(rol: string): boolean {
  return rol === "owner" || rol === "admin";
}

/**
 * El roster de `/organizacion/equipo` — task 013 Fase 2.
 *
 * Server component de punta a punta hasta aquí: esta pieza es la única
 * cliente, porque los dos diálogos (invitar, gestionar proyectos) necesitan
 * abrir/cerrarse sin ida y vuelta al servidor. Nada se calcula: el roster y
 * los proyectos por usuario ya llegan resueltos de `lib/queries/tenancy.ts`.
 */
export function TablaEquipo({
  usuarios,
  proyectosPorUsuario,
  proyectosDeLaOrganizacion,
  propioId,
}: {
  usuarios: readonly UsuarioDeOrganizacion[];
  /** Solo trae entrada para quienes NO alcanzan todo el tenant (`editor`/`viewer`). */
  proyectosPorUsuario: Readonly<Record<string, readonly Proyecto[]>>;
  proyectosDeLaOrganizacion: readonly Proyecto[];
  propioId: string;
}) {
  const [invitarAbierto, setInvitarAbierto] = useState(false);
  const [gestionando, setGestionando] = useState<UsuarioDeOrganizacion | null>(
    null,
  );

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Boton onClick={() => setInvitarAbierto(true)}>Invitar</Boton>
      </div>

      <Tabla className="min-w-[820px]">
        <EncabezadoTabla>
          <tr className="whitespace-nowrap border-b">
            <Th>Nombre</Th>
            <Th>Correo</Th>
            <Th>Rol</Th>
            <Th>Estatus</Th>
            <Th>Proyectos</Th>
            <Th className="text-right">Acciones</Th>
          </tr>
        </EncabezadoTabla>

        <CuerpoTabla>
          {usuarios.map((u) => {
            const esUnoMismo = u.id === propioId;
            const todoElTenant = alcanzaTodoElTenant(u.rol);
            const asignados = proyectosPorUsuario[u.id] ?? [];

            return (
              <tr key={u.id} className="whitespace-nowrap">
                <Td className="font-medium">{u.nombre}</Td>
                <Td className="text-muted-foreground">{u.email}</Td>
                <Td>{ETIQUETA_ROL[u.rol] ?? u.rol}</Td>
                <Td>
                  <Badge
                    texto={u.activo ? "Activo" : "Inactivo"}
                    variante={u.activo ? "vendida" : "disponible"}
                  />
                </Td>
                <Td>
                  {todoElTenant ? (
                    <span className="text-muted-foreground">
                      Todo el tenant
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setGestionando(u)}
                      className="text-primary underline-offset-2 hover:underline"
                    >
                      {asignados.length === 0
                        ? "Sin proyectos"
                        : `${asignados.length} proyecto(s)`}
                    </button>
                  )}
                </Td>
                <Td className="text-right">
                  <FormaAccion
                    accion={cambiarEstatusUsuario}
                    campos={{ usuarioId: u.id, activo: (!u.activo).toString() }}
                    etiqueta={u.activo ? "Desactivar" : "Reactivar"}
                    etiquetaEnCurso={u.activo ? "Desactivando…" : "Reactivando…"}
                    variante="fantasma"
                    disabled={esUnoMismo && u.activo}
                    title={
                      esUnoMismo && u.activo
                        ? "No puedes desactivar tu propia cuenta"
                        : undefined
                    }
                    className="inline-block"
                  />
                </Td>
              </tr>
            );
          })}
        </CuerpoTabla>
      </Tabla>

      <DialogoInvitar
        abierto={invitarAbierto}
        onCerrar={() => setInvitarAbierto(false)}
      />

      {gestionando && (
        <DialogoProyectos
          abierto
          onCerrar={() => setGestionando(null)}
          usuarioId={gestionando.id}
          nombreUsuario={gestionando.nombre}
          asignados={proyectosPorUsuario[gestionando.id] ?? []}
          disponibles={proyectosDeLaOrganizacion}
        />
      )}
    </div>
  );
}
