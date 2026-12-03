import "server-only";

import { desc, eq } from "drizzle-orm";
// Relativos y con extensión: `lib/asistente/agente.ts` importa este módulo, y
// ese archivo se carga también con `node --experimental-strip-types` desde
// `lib/probar-asistente.ts` — mismo motivo que `lectura.ts`/`catalogos.ts`.
import { db } from "../db/index.ts";
import {
  asistenteInstruccionesInCanonico,
  usuariosInCanonico,
} from "../db/schema.ts";

/**
 * El bloque de tono/reglas de negocio editable del asistente, por
 * organización — task 038.
 *
 * `clienteCrudo: false` en `eslint.config.mjs`, no `alcancePorId: false`:
 * este archivo nunca resuelve un `Alcance`, solo lee/escribe
 * `canonico.asistente_instrucciones` directo. No es `TablaAcotable` (tiene
 * `organizacion_id`, no `proyecto_id`) — mismo trato que `tenancy.ts`/
 * `catalogos.ts`/`telegram.ts`.
 *
 * Append-only: nunca hay un `update` ni un `delete` aquí. "Vigente" es la
 * fila más reciente por organización — ver el comentario de la migración
 * 036 sobre por qué append-only y no una columna con `update`.
 */

export type VersionDeInstrucciones = {
  id: string;
  texto: string;
  creadoPorNombre: string | null;
  creadoEn: string;
};

/** Las instrucciones vigentes, o `null` si nunca se ha guardado nada. */
export async function instruccionesVigentes(
  organizacionId: string,
): Promise<string | null> {
  const [fila] = await db
    .select({ texto: asistenteInstruccionesInCanonico.texto })
    .from(asistenteInstruccionesInCanonico)
    .where(eq(asistenteInstruccionesInCanonico.organizacionId, organizacionId))
    .orderBy(desc(asistenteInstruccionesInCanonico.creadoEn))
    .limit(1);

  return fila?.texto ?? null;
}

/** El historial completo, más reciente primero — para la pantalla de edición. */
export async function historialDeInstrucciones(
  organizacionId: string,
): Promise<VersionDeInstrucciones[]> {
  const filas = await db
    .select({
      id: asistenteInstruccionesInCanonico.id,
      texto: asistenteInstruccionesInCanonico.texto,
      creadoPorNombre: usuariosInCanonico.nombre,
      creadoEn: asistenteInstruccionesInCanonico.creadoEn,
    })
    .from(asistenteInstruccionesInCanonico)
    .leftJoin(
      usuariosInCanonico,
      eq(usuariosInCanonico.id, asistenteInstruccionesInCanonico.creadoPor),
    )
    .where(eq(asistenteInstruccionesInCanonico.organizacionId, organizacionId))
    .orderBy(desc(asistenteInstruccionesInCanonico.creadoEn));

  return filas.map((f) => ({ ...f, creadoPorNombre: f.creadoPorNombre ?? null }));
}

/** Guarda una versión nueva. Nunca actualiza ni borra una existente. */
export async function guardarInstrucciones(
  organizacionId: string,
  usuarioId: string,
  texto: string,
): Promise<void> {
  await db.insert(asistenteInstruccionesInCanonico).values({
    organizacionId,
    texto,
    creadoPor: usuarioId,
  });
}
