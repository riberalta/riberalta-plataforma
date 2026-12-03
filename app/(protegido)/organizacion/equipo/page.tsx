import { TablaEquipo } from "@/components/equipo/tabla-equipo";
import { proyectosDeUsuario, proyectosVisibles, usuariosDeLaOrganizacion } from "@/lib/queries/tenancy";
import { requiereRol } from "@/lib/usuario";

/**
 * `/organizacion/equipo` — task 013 Fase 2.
 *
 * Gateada con `requiereRol("owner", "admin")`: quien no administra ni
 * siquiera llega a pedir el roster. Es la primera pantalla del producto que
 * lee tablas fuera de las seis puertas de `lib/db/alcance.ts` —
 * `canonico.usuarios` y `canonico.proyecto_acceso` no son `TablaAcotable`—,
 * así que el acotamiento por organización vive en `lib/queries/tenancy.ts`,
 * no aquí.
 */
export default async function PaginaEquipo() {
  const { perfil, alcance } = await requiereRol("owner", "admin");

  const [usuarios, proyectosDeLaOrganizacion] = await Promise.all([
    usuariosDeLaOrganizacion(alcance),
    proyectosVisibles(alcance),
  ]);

  // Solo hace falta pedir los proyectos de quien NO alcanza todo el tenant —
  // `admin`/`owner` no tienen fila de `proyecto_acceso` que consultar.
  const porAsignar = usuarios.filter(
    (u) => u.rol !== "owner" && u.rol !== "admin",
  );
  const listas = await Promise.all(
    porAsignar.map((u) => proyectosDeUsuario(alcance, u.id)),
  );
  const proyectosPorUsuario = Object.fromEntries(
    porAsignar.map((u, indice) => [u.id, listas[indice]]),
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-seccion font-semibold">Equipo</h1>
        <p className="text-nota text-muted-foreground">
          {perfil.organizacionNombre} · quién entra, con qué rol, y a qué
          proyectos alcanza.
        </p>
      </div>

      <TablaEquipo
        usuarios={usuarios}
        proyectosPorUsuario={proyectosPorUsuario}
        proyectosDeLaOrganizacion={proyectosDeLaOrganizacion}
        propioId={perfil.id}
      />
    </div>
  );
}
