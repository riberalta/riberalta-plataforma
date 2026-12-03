"use client";

import { Dialogo } from "@/components/ui/dialogo";
import { asignarProyecto, revocarProyecto } from "@/app/actions/equipo";
import { FormaAccion } from "@/components/ui/forma-accion";

type Proyecto = { id: string; nombre: string };

/**
 * Los proyectos de un `editor`/`viewer` — asignar y revocar, uno a la vez.
 *
 * Sin `<select>` ni estado local: cada proyecto por agregar o por revocar es
 * su propia fila con su propio botón, cada uno un `FormaAccion` — el mismo
 * criterio que ya prefiere este producto (ver `components/carga/
 * zona-arrastre.tsx` sobre no montar una segunda ruta de datos hacia el
 * navegador cuando un formulario alcanza). Al enviar, `revalidatePath()` en
 * la Server Action refresca la página completa; este diálogo recibe las
 * listas actualizadas como props, sin que nadie tenga que sincronizar nada
 * a mano.
 */
export function DialogoProyectos({
  abierto,
  onCerrar,
  usuarioId,
  nombreUsuario,
  asignados,
  disponibles,
}: {
  abierto: boolean;
  onCerrar: () => void;
  usuarioId: string;
  nombreUsuario: string;
  asignados: readonly Proyecto[];
  /** Todos los proyectos de la organización. */
  disponibles: readonly Proyecto[];
}) {
  const idsAsignados = new Set(asignados.map((p) => p.id));
  const porAgregar = disponibles.filter((p) => !idsAsignados.has(p.id));

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={onCerrar}
      titulo={`Proyectos de ${nombreUsuario}`}
    >
      <div className="space-y-4">
        <section className="space-y-2">
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Asignados
          </p>
          {asignados.length === 0 ? (
            <p className="text-nota text-muted-foreground">
              Sin proyectos asignados — hoy no alcanza nada.
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {asignados.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <span className="text-dato">{p.nombre}</span>
                  <FormaAccion
                    accion={revocarProyecto}
                    campos={{ usuarioId, proyectoId: p.id }}
                    etiqueta="Revocar"
                    etiquetaEnCurso="Revocando…"
                    variante="fantasma"
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2 border-t pt-3">
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Agregar
          </p>
          {porAgregar.length === 0 ? (
            <p className="text-nota text-muted-foreground">
              Ya tiene todos los proyectos de la organización.
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {porAgregar.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <span className="text-dato">{p.nombre}</span>
                  <FormaAccion
                    accion={asignarProyecto}
                    campos={{ usuarioId, proyectoId: p.id }}
                    etiqueta="Agregar"
                    etiquetaEnCurso="Agregando…"
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Dialogo>
  );
}
