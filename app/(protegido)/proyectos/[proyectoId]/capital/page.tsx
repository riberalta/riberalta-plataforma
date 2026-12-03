import { notFound } from "next/navigation";
import { SinCapital } from "@/components/capital/sin-capital";
import { TablaCapital } from "@/components/capital/tabla-capital";
import { puedeOperar } from "@/lib/permisos";
import { capitalDelProyecto } from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Cap table del proyecto (task 032 Fase 3, carta §03.6/`app_pages_and_
 * functionality.md` línea 381): socio, comprometido, participación %,
 * hurdle %, aportado, distribuido y MOIC. Mismo patrón exacto que
 * `/tesoreria` — MVP de solo lectura sobre `lectura.v_capital` (migración
 * 009, ya existe: no hizo falta tocar SQL para esta pantalla). TIR y edición
 * del cap table quedan fuera de este task, igual que la deuda con
 * financiamiento externo.
 */
export default async function PaginaCapital({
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

  const socios = await capitalDelProyecto(alcance, proyectoId);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-seccion font-semibold">Capital</h1>
        <p className="text-nota text-muted-foreground">
          {proyecto.nombre} · quién comprometió cuánto, cuánto ha aportado y
          cuánto se le ha distribuido.
        </p>
      </div>

      {socios.length === 0 ? (
        <SinCapital
          proyectoId={proyectoId}
          puedeCargar={puedeOperar(proyecto.rolProyecto, usuario.rol)}
        />
      ) : (
        <>
          <TablaCapital socios={socios} />

          <a
            href={`/proyectos/${proyectoId}/capital/exportar`}
            className="inline-flex min-h-9 items-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
          >
            Exportar CSV
          </a>
        </>
      )}
    </div>
  );
}
