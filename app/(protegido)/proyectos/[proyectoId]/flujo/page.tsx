import { notFound } from "next/navigation";
import { GraficaFlujo } from "@/components/flujo/grafica-flujo";
import { SinFlujo } from "@/components/flujo/sin-flujo";
import { seriesPresentes } from "@/components/flujo/conceptos";
import { TablaFlujo } from "@/components/flujo/tabla-flujo";
import { puedeOperar } from "@/lib/permisos";
import { flujoMensual, totalesDeFlujo } from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Flujo mensual (carta §03.6): cobranza, egresos operativos, capital y
 * préstamos, por mes y por concepto. Solo lectura sobre
 * `lectura.v_flujo_mensual` — la vista ya suma; esta pantalla no calcula
 * nada (regla 2). La gráfica (task 027) pinta los mismos renglones que la
 * tabla, agrupados por mes, sin sumar el mes.
 */
export default async function PaginaFlujo({
  params,
}: {
  params: Promise<{ proyectoId: string }>;
}) {
  const { proyectoId } = await params;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const movimientos = await flujoMensual(alcance, proyectoId);
  // Un total por cada columna que pinta la tabla (task 055).
  const totales = await totalesDeFlujo(
    alcance,
    proyectoId,
    seriesPresentes(movimientos).map((s) => s.clave),
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-seccion font-semibold">Flujo</h1>
        <p className="text-nota text-muted-foreground">
          {proyecto.nombre} · cobranza, egresos, capital y préstamos, por mes.
        </p>
      </div>

      {movimientos.length === 0 ? (
        <SinFlujo
          proyectoId={proyectoId}
          puedeCargar={puedeOperar(proyecto.rolProyecto, usuario.rol)}
        />
      ) : (
        <>
          <GraficaFlujo movimientos={movimientos} />
          <TablaFlujo movimientos={movimientos} totales={totales} />
        </>
      )}
    </div>
  );
}
