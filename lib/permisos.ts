import type { RolOrganizacion } from "@/lib/usuario";

/**
 * Las reglas de quién puede qué.
 *
 * Viven aparte de `lib/queries/` a propósito: son lógica pura, sin conexión ni
 * `next/headers`, así que se pueden razonar y probar solas. Antes estaban
 * mezcladas con las consultas y por eso un error de permisos pasó desapercibido.
 *
 * **Nada de esto es la frontera de seguridad.** Decide qué se muestra; quien
 * teclee la ruta directo se topa con RLS y con la comprobación de la página.
 */

/**
 * La relación de un usuario con un proyecto.
 *
 * Desde la migración 011 es **membresía y nada más**: la fila de
 * `canonico.proyecto_acceso` existe o no existe. Su único trabajo anterior era
 * decidir quién veía costos, y el task 016 retiró esa compuerta entre roles
 * internos.
 *
 * Los dos roles del producto —`supervisor` y `usuario`— viven en el rol de
 * ORGANIZACIÓN, no aquí: lo que los distingue es cuántos proyectos alcanzan.
 */
export type RolProyecto = "miembro";

/**
 * Vocabulario que puede venir de la base.
 *
 * El enum `canonico.rol_proyecto` pasa a tener un solo valor con la 011. Las
 * dos entradas de compatibilidad cubren la ventana en que la migración esté
 * escrita pero todavía no aplicada en una instancia — sin ellas, la aplicación
 * lanzaría contra la base vieja.
 *
 * Cuando 011 esté aplicada en todas las instancias, se borran y el mapa queda
 * como identidad.
 */
export const ROLES_DE_PROYECTO: Record<string, RolProyecto> = {
  miembro: "miembro",
  // Vocabulario previo a la migración 011.
  viewer: "miembro",
  editor: "miembro",
};

/**
 * Traduce el valor que trae la base, o falla.
 *
 * Ruidoso a propósito. Un rol que no se entiende no puede convertirse en un
 * permiso por omisión: la versión anterior lo casteaba con `as RolProyecto`, y
 * el resultado fue que nadie —ni el owner— calificaba como operativo, sin un
 * solo error visible.
 */
export function interpretarRolProyecto(
  valor: string,
  proyectoId: string,
): RolProyecto {
  const rol = ROLES_DE_PROYECTO[valor];
  if (!rol) {
    throw new Error(
      `Rol de proyecto desconocido "${valor}" en el proyecto ${proyectoId}. ` +
        `Valores aceptados: ${Object.keys(ROLES_DE_PROYECTO).join(", ")}.`,
    );
  }
  return rol;
}

/** ¿El rol de organización permite escribir? */
export function organizacionPermiteEditar(rol: RolOrganizacion): boolean {
  return rol === "owner" || rol === "admin" || rol === "editor";
}

/**
 * ¿Puede operar sobre el proyecto (cargar, revisar, promover)?
 *
 * Recibe la membresía aunque no la mire: tenerla es condición previa —quien no
 * alcanza el proyecto no llega a preguntarse esto, porque `proyectosVisibles()`
 * no se lo lista y la página lo manda a 404. Lo que decide es el rol de
 * organización.
 *
 * Se conserva el parámetro para que la firma siga expresando "esta pregunta es
 * sobre un proyecto concreto" y para no reescribir cada llamada el día que la
 * membresía vuelva a graduarse — que es justo lo que pasará cuando llegue la
 * capa de inversionistas.
 */
export function puedeOperar(
  _membresia: RolProyecto,
  rolOrganizacion: RolOrganizacion,
): boolean {
  return organizacionPermiteEditar(rolOrganizacion);
}

/** ¿Puede administrar la organización (equipo y catálogos)? */
export function puedeAdministrar(rolOrganizacion: RolOrganizacion): boolean {
  return rolOrganizacion === "owner" || rolOrganizacion === "admin";
}

/** ¿Alcanza todos los proyectos de su organización sin fila de acceso? */
export function alcanzaTodoElTenant(rolOrganizacion: RolOrganizacion): boolean {
  return puedeAdministrar(rolOrganizacion);
}
