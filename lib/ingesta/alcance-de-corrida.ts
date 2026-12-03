import "server-only";

import { eq } from "drizzle-orm";
// Relativos y con extensión, no `@/lib/…` — igual que `lib/db/alcance.ts` y
// por la misma razón: este módulo tiene que poder cargarse con
// `node --experimental-strip-types`, que no conoce el alias `@/`. Es lo que
// permite probarlo contra una base real sin levantar Next completo.
import { db } from "../db/index.ts";
import {
  alcanceDeUsuarioId,
  alcanzaProyecto,
  type Alcance,
} from "../db/alcance.ts";
import { corridasInIngesta, documentosInIngesta } from "../db/schema.ts";

/**
 * De dónde saca el worker su `Alcance` — task 009 §8.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ ESTE MÓDULO EXISTE Y POR QUÉ ESTÁ EN LA LISTA AUTORIZADA
 * ---------------------------------------------------------------------------
 * `insertarEn()` exige un `Alcance`, y el único constructor es
 * `alcanceDeUsuarioId()` — restringido a `lib/usuario.ts` porque en `app/` el id
 * podría venir de una petición, y eso es suplantación.
 *
 * El worker (`/api/ingesta/procesar`) no tiene sesión: lo dispara un secreto
 * compartido, no un usuario con cookie. **No puede usar `service_role`** —sería
 * la segunda puerta a la base que el task 019 cerró— así que necesita un tercer
 * camino, distinto de "sesión" y de "evadir RLS": **la corrida se ejecuta a
 * nombre de quien subió el archivo.**
 *
 * `documentos.subido_por` ya está en la base desde antes de que exista la
 * corrida, y **no viaja en el payload** de `/api/ingesta/procesar` — el
 * `corridaId` sí, pero de ahí este módulo llega al usuario leyendo la base, no
 * confiando en la petición. Es la misma garantía que da `alcanceDeUsuarioId()`
 * para cualquier otro caso: deriva, no fabrica.
 *
 * Tres propiedades que se ganan:
 * - El worker no puede escribir más de lo que el usuario que subió el archivo
 *   podía escribir — no hay un segundo juego de privilegios que vigilar.
 * - Si ese usuario se desactiva o pierde el proyecto a media corrida, esta
 *   función lo detecta y quien llama la detiene con un motivo explícito, en vez
 *   de seguir escribiendo con los privilegios de nadie.
 * - El id no viaja por la red: sale de la fila del documento, así que el
 *   secreto compartido de la ruta protege el disparo, no la autorización.
 */

export type ResultadoAlcanceDeCorrida =
  | { ok: true; alcance: Alcance; proyectoId: string }
  | { ok: false; motivo: string };

/**
 * Resuelve el `Alcance` bajo el cual debe correr una corrida.
 *
 * Lee `corridas` y `documentos` con el cliente crudo — a propósito: en este
 * punto todavía no hay `Alcance` que pasarle a `seleccionarEn()`, es justo lo
 * que esta función está resolviendo. Nada de lo que lee aquí se devuelve tal
 * cual a quien llama: solo sirve para derivar el alcance, que es lo único que
 * sale de esta función.
 */
export async function alcanceDeCorrida(
  corridaId: string,
): Promise<ResultadoAlcanceDeCorrida> {
  const [fila] = await db
    .select({
      proyectoId: corridasInIngesta.proyectoId,
      subidoPor: documentosInIngesta.subidoPor,
    })
    .from(corridasInIngesta)
    .innerJoin(
      documentosInIngesta,
      eq(documentosInIngesta.id, corridasInIngesta.documentoId),
    )
    .where(eq(corridasInIngesta.id, corridaId))
    .limit(1);

  if (!fila) {
    return { ok: false, motivo: `La corrida ${corridaId} no existe.` };
  }

  // `subido_por` es nulo si el usuario que subió el archivo se borró después
  // (`documentos_subido_por_fkey` es `on delete set null`). Sin un usuario del
  // cual derivar, no hay alcance que resolver — y no hay a quién imputarle la
  // escritura.
  if (!fila.subidoPor) {
    return {
      ok: false,
      motivo:
        `El documento de la corrida ${corridaId} no tiene quién lo subió ` +
        `(la cuenta que lo subió ya no existe). No hay un alcance del cual ` +
        `derivar la escritura.`,
    };
  }

  const alcance = await alcanceDeUsuarioId(fila.subidoPor);

  if (!alcance) {
    return {
      ok: false,
      motivo:
        `El usuario ${fila.subidoPor}, que subió el archivo de la corrida ` +
        `${corridaId}, ya no tiene una cuenta activa. La corrida no puede ` +
        `escribir a nombre de nadie.`,
    };
  }

  if (!alcanzaProyecto(alcance, fila.proyectoId)) {
    return {
      ok: false,
      motivo:
        `El usuario ${fila.subidoPor} ya no tiene acceso al proyecto ` +
        `${fila.proyectoId}. Puede haber perdido la asignación después de subir ` +
        `el archivo.`,
    };
  }

  return { ok: true, alcance, proyectoId: fila.proyectoId };
}
