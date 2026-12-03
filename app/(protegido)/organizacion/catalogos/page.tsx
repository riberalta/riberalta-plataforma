import { PestanasCatalogos } from "@/components/catalogos/pestanas-catalogos";
import {
  cuentasDeLaOrganizacion,
  partidasDeLaOrganizacion,
  perfilesDeMapeoActivos,
  reglasDeRuteo,
  tercerosDeLaOrganizacion,
} from "@/lib/queries/catalogos";
import { requiereRol } from "@/lib/usuario";

/**
 * `/organizacion/catalogos` — task 013 Fase 3.
 *
 * Gateada igual que `/organizacion/equipo`: `requiereRol("owner", "admin")`.
 * Las cuatro pestañas comparten el mismo acotamiento a mano por
 * `organizacion_id` de `lib/queries/catalogos.ts` — ninguna de estas tablas
 * es `TablaAcotable`.
 */
export default async function PaginaCatalogos() {
  const { perfil, alcance } = await requiereRol("owner", "admin");

  const [cuentas, partidas, terceros, reglas, perfiles] = await Promise.all([
    cuentasDeLaOrganizacion(alcance),
    partidasDeLaOrganizacion(alcance),
    tercerosDeLaOrganizacion(alcance),
    reglasDeRuteo(alcance),
    perfilesDeMapeoActivos(alcance),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-seccion font-semibold">Catálogos</h1>
        <p className="text-nota text-muted-foreground">
          {perfil.organizacionNombre} · cuentas, alias, partidas, terceros y
          reglas de ruteo.
        </p>
      </div>

      <PestanasCatalogos
        cuentas={cuentas}
        partidas={partidas}
        terceros={terceros}
        reglas={reglas}
        perfiles={perfiles}
      />
    </div>
  );
}
