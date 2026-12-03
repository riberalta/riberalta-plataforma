import { notFound } from "next/navigation";
import { SinCaja } from "@/components/tesoreria/sin-caja";
import { TablaCaja } from "@/components/tesoreria/tabla-caja";
import { puedeOperar } from "@/lib/permisos";
import { cajaPorCuenta, totalesDeCaja } from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Tesorería básica (task 025, carta §03.5): ingresos, egresos, capital y
 * saldo por cuenta. MVP de solo lectura sobre `lectura.v_caja_por_cuenta` —
 * sin filtros ni exportar. El capital entra al saldo desde la migración 044
 * (task 054): el saldo es el del banco.
 */
export default async function PaginaTesoreria({
  params,
}: {
  params: Promise<{ proyectoId: string }>;
}) {
  const { proyectoId } = await params;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  // Misma tercera capa que el resto de las pantallas del proyecto: 404, no
  // "no tienes permiso" — para quien no alcanza el proyecto, la página no
  // existe.
  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const [cuentas, totales] = await Promise.all([
    cajaPorCuenta(alcance, proyectoId),
    totalesDeCaja(alcance, proyectoId),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-seccion font-semibold">Tesorería</h1>
        <p className="text-nota text-muted-foreground">
          {proyecto.nombre} · cuánto entró, cuánto salió y qué saldo queda
          en cada cuenta, incluidas las aportaciones de capital.
        </p>
      </div>

      {cuentas.length === 0 ? (
        <SinCaja
          proyectoId={proyectoId}
          puedeCargar={puedeOperar(proyecto.rolProyecto, usuario.rol)}
        />
      ) : (
        <TablaCaja cuentas={cuentas} totales={totales} />
      )}
    </div>
  );
}
