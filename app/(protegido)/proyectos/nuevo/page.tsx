import Link from "next/link";
import { notFound } from "next/navigation";
import { FormularioNuevoProyecto } from "@/components/proyectos-nuevos/formulario-nuevo-proyecto";
import { puedeAdministrar } from "@/lib/permisos";
import { requiereSesion } from "@/lib/usuario";

/**
 * "Nuevo proyecto" — task 065, fase A. Nombre, tipo y estatus bastan; la
 * ficha se llena aquí a mano o, en el paso siguiente, leyendo los documentos
 * del proyecto (presentación, proforma, term sheet, notas).
 *
 * Solo `owner`/`admin`. La acción lo vuelve a comprobar: esta página no es la
 * frontera.
 */
export default async function PaginaNuevoProyecto() {
  const { perfil } = await requiereSesion();
  if (!puedeAdministrar(perfil.rol)) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href="/proyectos" className="text-nota text-muted-foreground hover:text-foreground">
          ← Proyectos
        </Link>
        <p className="mt-4 text-micro font-medium uppercase tracking-[.28em] text-primary">Alta</p>
        <h1 className="mt-2 font-display text-[2.4rem] font-medium leading-none">Nuevo proyecto</h1>
        <p className="mt-3 text-nota text-muted-foreground">
          Empieza con el nombre. Si tienes una presentación, proforma, term sheet o notas, después de crearlo los subes en
          su Ficha y la plataforma propone los datos con la cita de dónde salió cada uno. Nada se guarda sin que lo
          confirmes.
        </p>
      </div>
      <FormularioNuevoProyecto />
    </div>
  );
}
