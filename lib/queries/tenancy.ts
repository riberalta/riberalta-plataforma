import "server-only";

import { cache } from "react";
import { and, asc, eq, inArray } from "drizzle-orm";
// Relativos y con extensión: sin `next/headers` de por medio, este módulo carga
// desde node y por tanto es probable. Ver `lib/inventario.ts`. `server-only`
// no lo estorba: resuelve a un no-op bajo la condición `react-server` con la
// que corre `pruebas:alcance` (`node --conditions=react-server`), y solo
// truena de verdad si algo del cliente llega a importar este módulo como
// valor — que es justo lo que este marcador existe para impedir. Sin él,
// nada en tiempo de build avisaba si un componente de cliente importara
// `usuariosDeLaOrganizacion()` (o cualquier función de este archivo) y
// arrastrara el cliente de Drizzle al bundle del navegador — hallazgo del
// code review de Fase 1 del task 013, 2-sep-2026.
import { db } from "../db/index.ts";
import { type Alcance } from "../db/alcance.ts";
import {
  proyectoAccesoInCanonico,
  proyectosInCanonico,
  usuariosInCanonico,
} from "../db/schema.ts";
import { alcanzaTodoElTenant, interpretarRolProyecto, type RolProyecto } from "../permisos.ts";
import type { RolOrganizacion } from "../usuario.ts";

export type ProyectoVisible = {
  id: string;
  nombre: string;
  slug: string;
  tipo: string;
  fase: string;
  ubicacion: string | null;
  /** Liga `https://` al recorrido 360° (migración 040), o `null`. */
  tourVirtualUrl: string | null;
  /** Ruta de la portada en el bucket `expedientes` (migración 042), o `null`. */
  portadaRuta: string | null;
  /** Ruta de la foto del mosaico de unidades (migración 043), o `null`. */
  mosaicoRuta: string | null;
  /** Task 065 (migración 049): `activo` va al portafolio; los demás, a Pipeline. */
  estatusPipeline: "prospecto" | "en_pausa" | "descartado" | "activo";
  motivoEstatus: string | null;
  estatusCambiadoEn: string | null;
  rolProyecto: RolProyecto;
};

/**
 * Los proyectos que este usuario puede ver, con su rol en cada uno.
 *
 * ---------------------------------------------------------------------------
 * Qué cambió con el task 019
 * ---------------------------------------------------------------------------
 * **Qué proyectos existen ya no lo decide RLS: lo decide el `Alcance`.** La
 * versión anterior consultaba `canonico.proyectos` sin filtro y confiaba en que
 * la base recortara; ahora esa misma consulta devolvería el portafolio de todos
 * los inquilinos, así que el `inArray` sobre `alcance.proyectoIds` es la
 * frontera y no una comodidad.
 *
 * Recibe el `Alcance` y no un `usuarioId` con su rol, que es lo que recibía
 * antes. La diferencia importa: aquellos dos argumentos podían venir de
 * cualquier parte, y este solo se puede obtener de `requiereSesion()`.
 *
 * ---------------------------------------------------------------------------
 * El rol por proyecto
 * ---------------------------------------------------------------------------
 * Se sigue negando a inventarlo, con una excepción explícita: `owner` y `admin`
 * —el `supervisor` del modelo de dos roles del task 016— alcanzan todos los
 * proyectos de su organización aunque no tengan fila en `proyecto_acceso`. Es lo
 * mismo que define `canonico.proyectos_visibles()` en `008_rls.sql`, y por eso
 * `alcance.proyectoIds` ya los trae: aquí solo hay que ponerles rol.
 *
 * Va con `left join` y no con dos consultas: los ids ya vienen acotados por el
 * alcance, así que unir el rol en la misma consulta no amplía nada y evita el
 * segundo viaje. **Dos consultas son dos instantes**, y era una de las razones
 * de este task.
 *
 * ---------------------------------------------------------------------------
 * Por qué va envuelta en `cache()`
 * ---------------------------------------------------------------------------
 * La llaman el layout protegido **y** cada `page.tsx` de abajo, que en un render
 * completo corren en la misma petición: era la misma consulta dos veces, en las
 * seis pantallas. `sesionActual()` ya estaba envuelta por esta razón y esto se
 * quedó fuera.
 *
 * Funciona porque `alcance` es la **misma referencia** en las dos llamadas —sale
 * de `sesionActual()`, que sí está cacheada— y `cache()` deduplica por identidad
 * de argumento. Si algún día alguien reconstruye el alcance por pantalla, esto
 * deja de servir sin avisar; esa es la dependencia que hay que cuidar.
 */
export const proyectosVisibles = cache(async function proyectosVisibles(
  alcance: Alcance,
): Promise<ProyectoVisible[]> {
  if (alcance.proyectoIds.length === 0) return [];

  const filas = await db
    .select({
      id: proyectosInCanonico.id,
      nombre: proyectosInCanonico.nombre,
      slug: proyectosInCanonico.slug,
      tipo: proyectosInCanonico.tipo,
      fase: proyectosInCanonico.fase,
      ubicacion: proyectosInCanonico.ubicacion,
      tourVirtualUrl: proyectosInCanonico.tourVirtualUrl,
      portadaRuta: proyectosInCanonico.portadaRuta,
      mosaicoRuta: proyectosInCanonico.mosaicoRuta,
      estatusPipeline: proyectosInCanonico.estatusPipeline,
      motivoEstatus: proyectosInCanonico.motivoEstatus,
      estatusCambiadoEn: proyectosInCanonico.estatusCambiadoEn,
      rolAcceso: proyectoAccesoInCanonico.rol,
    })
    .from(proyectosInCanonico)
    .leftJoin(
      proyectoAccesoInCanonico,
      and(
        eq(proyectoAccesoInCanonico.proyectoId, proyectosInCanonico.id),
        eq(proyectoAccesoInCanonico.usuarioId, alcance.usuarioId),
      ),
    )
    .where(
      and(
        // La frontera. `organizacion_id` no hace falta aquí porque
        // `proyectoIds` ya salió de un filtro por organización — el mismo
        // razonamiento en cadena que documenta `lib/db/alcance.ts`.
        inArray(proyectosInCanonico.id, [...alcance.proyectoIds]),
      ),
    )
    .orderBy(asc(proyectosInCanonico.nombre));

  // Task 065 §5 (review): un proyecto de pipeline (prospecto, en pausa,
  // descartado) solo existe para quien administra. Filtrarlo AQUÍ lo quita
  // del selector, de cada página `/proyectos/[id]/*` y de las acciones que
  // validan contra esta lista, aunque alguien tenga fila en
  // `proyecto_acceso`. El alcance no cambia: esto es visibilidad.
  const veTodo = alcanzaTodoElTenant(alcance.rolOrganizacion);
  return filas.filter((fila) => veTodo || fila.estatusPipeline === "activo").map((fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    slug: fila.slug,
    tipo: fila.tipo,
    fase: fila.fase,
    ubicacion: fila.ubicacion,
    tourVirtualUrl: fila.tourVirtualUrl,
    portadaRuta: fila.portadaRuta,
    mosaicoRuta: fila.mosaicoRuta,
    estatusPipeline: fila.estatusPipeline,
    motivoEstatus: fila.motivoEstatus,
    estatusCambiadoEn: fila.estatusCambiadoEn,
    // Sin fila de acceso, el rol es el de la excepción de administración. Que
    // el id esté en `proyectoIds` ya demuestra que le corresponde: o tiene fila,
    // o alcanza todo el tenant. `interpretarRolProyecto` sigue siendo ruidoso
    // ante un valor que no entiende, que es como se detectó el bug del task 003.
    rolProyecto: fila.rolAcceso
      ? interpretarRolProyecto(fila.rolAcceso, fila.id)
      : "miembro",
  }));
});

export type UsuarioDeOrganizacion = {
  id: string;
  nombre: string;
  email: string;
  rol: RolOrganizacion;
  activo: boolean;
};

/**
 * El roster de la organización del usuario en sesión — task 013 §2 Decisión 2.
 *
 * ---------------------------------------------------------------------------
 * Acotada a mano, no por las seis puertas
 * ---------------------------------------------------------------------------
 * `canonico.usuarios` no es `TablaAcotable`: no tiene `proyecto_id`, solo
 * `organizacion_id`, así que ninguna de las seis puertas de `lib/db/
 * alcance.ts` la alcanza. Mismo patrón que `perfilDeCorrida()` en
 * `lib/queries/ingesta.ts` — el único precedente de este repo para una tabla
 * en la misma situación —: `eq(organizacionId, alcance.organizacionId)`
 * escrito a mano, sin la red de tipos que protege a `seleccionarDe()`/
 * `seleccionarEn()`. Sin este filtro, la función devolvería el roster de
 * **todas** las organizaciones a la primera pantalla que la use sin pensarlo
 * — el mismo modo de falla silencioso que el resto de la frontera.
 *
 * `agente` no aparece hoy en ningún ambiente (reservado para el bot de
 * Telegram, fase posterior) pero no se filtra aquí: esta función es el
 * roster completo, y decidir qué rol se muestra u ofrece es de la pantalla
 * que la consuma, no de la consulta.
 */
export async function usuariosDeLaOrganizacion(
  alcance: Alcance,
): Promise<UsuarioDeOrganizacion[]> {
  const filas = await db
    .select({
      id: usuariosInCanonico.id,
      nombre: usuariosInCanonico.nombre,
      email: usuariosInCanonico.email,
      rol: usuariosInCanonico.rol,
      activo: usuariosInCanonico.activo,
    })
    .from(usuariosInCanonico)
    .where(eq(usuariosInCanonico.organizacionId, alcance.organizacionId))
    .orderBy(asc(usuariosInCanonico.nombre));

  return filas.map((fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    email: fila.email,
    rol: fila.rol as RolOrganizacion,
    activo: fila.activo,
  }));
}

/**
 * Los proyectos asignados a un usuario — task 013 Fase 2, para la fila
 * expandible de `/organizacion/equipo`.
 *
 * Acotada a mano por el `organizacion_id` del **proyecto**, no del usuario:
 * `canonico.proyecto_acceso` no tiene columna de organización propia (solo
 * `usuario_id`/`proyecto_id`), así que la frontera entre inquilinos pasa por
 * el `join` contra `canonico.proyectos`, que sí la tiene. Un `usuarioId` de
 * otra organización simplemente no cruza con ningún proyecto de la mía —
 * la función es segura de llamar con cualquier id, no solo con uno ya
 * verificado.
 */
export async function proyectosDeUsuario(
  alcance: Alcance,
  usuarioId: string,
): Promise<{ id: string; nombre: string }[]> {
  return db
    .select({ id: proyectosInCanonico.id, nombre: proyectosInCanonico.nombre })
    .from(proyectoAccesoInCanonico)
    .innerJoin(
      proyectosInCanonico,
      eq(proyectosInCanonico.id, proyectoAccesoInCanonico.proyectoId),
    )
    .where(
      and(
        eq(proyectoAccesoInCanonico.usuarioId, usuarioId),
        eq(proyectosInCanonico.organizacionId, alcance.organizacionId),
      ),
    )
    .orderBy(asc(proyectosInCanonico.nombre));
}

export type NuevoUsuario = {
  /** El id que ya devolvió `auth.admin.inviteUserByEmail()` — no se genera aquí. */
  id: string;
  nombre: string;
  email: string;
  /** Nunca `owner`/`viewer`/`agente` desde este camino — ver Decisión 6 del task 013. */
  rol: "admin" | "editor";
};

/**
 * Da de alta la fila de `canonico.usuarios` de un invitado ya creado en
 * `auth.users` — task 013 §8, `invitarUsuario()`.
 *
 * Acotada a mano, mismo motivo que `usuariosDeLaOrganizacion()`:
 * `canonico.usuarios` no es `TablaAcotable`. `organizacionId` se **impone**
 * desde el alcance de quien invita, nunca se acepta como parámetro — el
 * mismo argumento que ya usa `insertarEn()` para las tablas de proyecto.
 */
export async function crearUsuarioDeOrganizacion(
  alcance: Alcance,
  nuevo: NuevoUsuario,
): Promise<void> {
  await db.insert(usuariosInCanonico).values({
    id: nuevo.id,
    organizacionId: alcance.organizacionId,
    nombre: nuevo.nombre,
    email: nuevo.email,
    rol: nuevo.rol,
  });
}

/**
 * Activa o desactiva un usuario del roster.
 *
 * Acotada por `organizacion_id` **en el `where`**, no solo verificada antes:
 * así un `usuarioId` de otra organización no actualiza cero filas por
 * casualidad, las actualiza cero filas porque el filtro se lo impide, y
 * `filas.length === 0` es la señal de "no era tuyo" que la Server Action usa
 * para distinguir ese caso de un id que no existe en absoluto.
 */
export async function cambiarActivoDeUsuario(
  alcance: Alcance,
  usuarioId: string,
  activo: boolean,
): Promise<{ id: string }[]> {
  return db
    .update(usuariosInCanonico)
    .set({ activo })
    .where(
      and(
        eq(usuariosInCanonico.id, usuarioId),
        eq(usuariosInCanonico.organizacionId, alcance.organizacionId),
      ),
    )
    .returning({ id: usuariosInCanonico.id });
}

/**
 * Asigna un proyecto a un usuario, o lo revoca — task 013 Fase 2.
 *
 * `proyectoId` se verifica contra `alcance.proyectoIds` **antes** de tocar la
 * base: para un `admin` eso es todo el tenant (`alcanzaTodoElTenant()` ya lo
 * resolvió así en `alcance.ts`), así que no hace falta una regla aparte para
 * "el admin puede asignar cualquier proyecto de su organización" — ya es
 * cierto por construcción. `usuarioId` se verifica aparte, contra la
 * organización: sin ese candado, un `admin` podría dar de alta el acceso de
 * un usuario de OTRA organización a un proyecto de la suya, y ese usuario
 * ajeno pasaría a ver datos que no le tocan la próxima vez que inicie sesión.
 */
export async function asignarProyectoAUsuario(
  alcance: Alcance,
  usuarioId: string,
  proyectoId: string,
): Promise<void> {
  if (!alcance.proyectoIds.includes(proyectoId)) {
    throw new Error("Ese proyecto no está en tu alcance.");
  }

  const [usuario] = await db
    .select({ organizacionId: usuariosInCanonico.organizacionId })
    .from(usuariosInCanonico)
    .where(eq(usuariosInCanonico.id, usuarioId));

  if (!usuario || usuario.organizacionId !== alcance.organizacionId) {
    throw new Error("Ese usuario no pertenece a tu organización.");
  }

  await db
    .insert(proyectoAccesoInCanonico)
    .values({ usuarioId, proyectoId })
    .onConflictDoNothing();
}

/** La revocación no necesita el candado de `usuarioId`: borrar una fila que
 * no era del usuario objetivo no puede filtrar nada, solo no borrar nada. */
export async function revocarProyectoDeUsuario(
  alcance: Alcance,
  usuarioId: string,
  proyectoId: string,
): Promise<void> {
  if (!alcance.proyectoIds.includes(proyectoId)) {
    throw new Error("Ese proyecto no está en tu alcance.");
  }

  await db
    .delete(proyectoAccesoInCanonico)
    .where(
      and(
        eq(proyectoAccesoInCanonico.usuarioId, usuarioId),
        eq(proyectoAccesoInCanonico.proyectoId, proyectoId),
      ),
    );
}
