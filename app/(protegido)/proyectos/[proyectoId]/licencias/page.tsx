import { notFound } from "next/navigation";
import { FormularioLicencia } from "@/components/licencias/formulario-licencia";
import { SinLicencias } from "@/components/licencias/sin-licencias";
import { TablaLicencias } from "@/components/licencias/tabla-licencias";
import { puedeOperar } from "@/lib/permisos";
import { licenciasDeProyectos } from "@/lib/queries/lectura";
import { proyectosVisibles, usuariosDeLaOrganizacion } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Licencias y permisos (carta §03.6): vigencia, responsable y semáforo de
 * riesgo por licencia, sobre `lectura.v_licencias_alerta` — la vista decide
 * `alerta` contra la fecha de hoy; esta pantalla solo la pinta.
 *
 * Desde el task 060 también se capturan aquí ("Nueva licencia") y cada fila
 * muestra o recibe su PDF. La lista de responsables sale de los usuarios
 * activos de la organización.
 */
export default async function PaginaLicencias({
  params,
}: {
  params: Promise<{ proyectoId: string }>;
}) {
  const { proyectoId } = await params;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const puedeEditar = puedeOperar(proyecto.rolProyecto, usuario.rol);

  const [licencias, usuarios] = await Promise.all([
    licenciasDeProyectos(alcance, [proyectoId]),
    puedeEditar ? usuariosDeLaOrganizacion(alcance) : Promise.resolve([]),
  ]);
  const responsables = usuarios
    .filter((u) => u.activo)
    .map((u) => ({ id: u.id, nombre: u.nombre }));

  const formulario = puedeEditar ? (
    <FormularioLicencia proyectoId={proyectoId} usuarios={responsables} />
  ) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-seccion font-semibold">Licencias</h1>
          <p className="text-nota text-muted-foreground">
            {proyecto.nombre} · vigencia, responsable y riesgo de vencimiento.
          </p>
        </div>
        {formulario}
      </div>

      {licencias.length === 0 ? (
        <SinLicencias proyectoId={proyectoId} puedeCargar={puedeEditar} />
      ) : (
        <TablaLicencias
          licencias={licencias}
          proyectoId={proyectoId}
          puedeEditar={puedeEditar}
        />
      )}
    </div>
  );
}
