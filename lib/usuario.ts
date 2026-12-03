import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { alcanceDeUsuarioId, type Alcance } from "@/lib/db/alcance";
import { organizacionesInCanonico, usuariosInCanonico } from "@/lib/db/schema";
import { crearClienteServidor } from "@/lib/supabase/server";

/**
 * Sesión, perfil y alcance — la puerta de entrada de toda página protegida.
 *
 * ---------------------------------------------------------------------------
 * Qué cambió con el task 019 (Task 3.0)
 * ---------------------------------------------------------------------------
 * El perfil se leía por PostgREST y RLS decidía si la fila era visible. Ahora se
 * lee por Drizzle con el rol `postgres`, que evita RLS, así que **la consulta
 * trae el perfil de cualquier id que se le pase**. Por eso el id no sale de un
 * argumento: sale de `getUser()`, que valida el JWT contra Supabase Auth.
 *
 * Era el consumidor de PostgREST que el inventario del task no había contado, y
 * el más crítico: de aquí cuelgan las ocho páginas protegidas y la única
 * escritura del producto. Después del `revoke` de la migración 017, la versión
 * anterior habría dejado de funcionar y con ella la aplicación entera.
 *
 * **La identidad la sigue resolviendo Supabase Auth.** Lo que se movió es de
 * dónde se lee el perfil, no quién dice quién eres.
 */

export type RolOrganizacion =
  | "owner"
  | "admin"
  | "editor"
  | "viewer"
  | "agente";

export type PerfilUsuario = {
  id: string;
  nombre: string;
  email: string;
  rol: RolOrganizacion;
  organizacionId: string;
  organizacionNombre: string;
};

/**
 * El resultado de resolver la sesión, con los tres desenlaces separados.
 *
 * ⚠️ **Son tres y no dos, y confundir dos de ellos ya costó un bug.** Mandar a
 * `/login` a quien SÍ tiene sesión pero no perfil produce un bucle: el
 * middleware ve la sesión válida y lo devuelve a `/`. Es el estado normal de
 * todo invitado recién dado de alta en `auth.users`, así que el primero al que
 * le pasara se habría quedado fuera con un `ERR_TOO_MANY_REDIRECTS` que no dice
 * nada de la causa.
 *
 * La primera versión de este task devolvía `Alcance | null` y colapsaba
 * `sin-sesion` con `sin-perfil` en el mismo `null`. El comentario decía que
 * quien llamara debía distinguirlos; el tipo no se lo permitía. Esta unión
 * discriminada lo arregla de raíz: no hay forma de manejar el resultado sin
 * decidir qué hacer con cada caso.
 */
export type Sesion =
  | { estado: "sin-sesion" }
  | { estado: "sin-perfil"; usuarioId: string }
  | { estado: "ok"; perfil: PerfilUsuario; alcance: Alcance };

/**
 * Resuelve la sesión en curso.
 *
 * Envuelta en `cache()` de React: el layout protegido y la página que responde
 * la piden en la misma petición, y así se resuelve una sola vez.
 */
export const sesionActual = cache(async function sesionActual(): Promise<Sesion> {
  const supabase = await crearClienteServidor();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { estado: "sin-sesion" };

  const [fila] = await db
    .select({
      id: usuariosInCanonico.id,
      nombre: usuariosInCanonico.nombre,
      email: usuariosInCanonico.email,
      rol: usuariosInCanonico.rol,
      activo: usuariosInCanonico.activo,
      organizacionId: usuariosInCanonico.organizacionId,
      organizacionNombre: organizacionesInCanonico.nombre,
      organizacionActiva: organizacionesInCanonico.activo,
    })
    .from(usuariosInCanonico)
    .innerJoin(
      organizacionesInCanonico,
      eq(organizacionesInCanonico.id, usuariosInCanonico.organizacionId),
    )
    .where(eq(usuariosInCanonico.id, user.id))
    .limit(1);

  // Sin perfil, desactivado, y organización desactivada se tratan igual **a
  // propósito**: los tres son "esta cuenta no opera en el producto", y la
  // pantalla de `/sin-perfil` es la que explica qué hacer. Distinguirlos en la
  // interfaz le diría a alguien de un tenant apagado que su cuenta sigue viva,
  // que no es información que le toque deducir de una redirección. El kill
  // switch del tenant — task 013 §2 Decisión 2 — no lo comprobaba nadie antes
  // de esto, ni bajo RLS ni aquí.
  if (!fila || !fila.activo || !fila.organizacionActiva) {
    return { estado: "sin-perfil", usuarioId: user.id };
  }

  const alcance = await alcanceDeUsuarioId(user.id);

  // `alcanceDeUsuarioId` repite las comprobaciones de arriba contra la misma
  // fila, así que este null no debería poder ocurrir. Si ocurre, alguien cambió
  // una de las dos y no la otra, y es mejor un error que un alcance inventado.
  if (!alcance) {
    throw new Error(
      `El usuario ${user.id} tiene perfil activo pero no resolvió alcance. ` +
        `Las condiciones de sesionActual() y alcanceDeUsuarioId() divergieron.`,
    );
  }

  return {
    estado: "ok",
    perfil: {
      id: fila.id,
      nombre: fila.nombre,
      email: fila.email,
      rol: fila.rol as RolOrganizacion,
      organizacionId: fila.organizacionId,
      organizacionNombre: fila.organizacionNombre,
    },
    alcance,
  };
});

/**
 * El perfil de aplicación del usuario en sesión, o `null`.
 *
 * Se conserva por compatibilidad con lo que ya la llamaba. Para código nuevo,
 * `requiereSesion()` es mejor: devuelve el alcance de paso y no obliga a
 * consultar dos veces.
 */
export async function usuarioActual(): Promise<PerfilUsuario | null> {
  const sesion = await sesionActual();
  return sesion.estado === "ok" ? sesion.perfil : null;
}

/**
 * Exige sesión con perfil. Devuelve el perfil **y el alcance**.
 *
 * Que devuelva los dos no es comodidad: es que **toda página protegida necesita
 * los dos**, y separarlos invitaba a que alguien resolviera el perfil, se le
 * olvidara el alcance y consultara sin frontera. Aquí no hay forma de tener uno
 * sin el otro.
 */
export async function requiereSesion(): Promise<{
  perfil: PerfilUsuario;
  alcance: Alcance;
}> {
  const sesion = await sesionActual();

  switch (sesion.estado) {
    case "sin-sesion":
      redirect("/login");
    case "sin-perfil":
      redirect("/sin-perfil");
    case "ok":
      return { perfil: sesion.perfil, alcance: sesion.alcance };
  }
}

/** Exige uno de los roles dados. Para rutas de administración. */
export async function requiereRol(...roles: RolOrganizacion[]): Promise<{
  perfil: PerfilUsuario;
  alcance: Alcance;
}> {
  const sesion = await requiereSesion();
  if (!roles.includes(sesion.perfil.rol)) redirect("/sin-permiso");
  return sesion;
}
