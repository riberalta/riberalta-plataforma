import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";
// Relativos y con extensión, no `@/lib/…` — mismo motivo que `extractor.ts`.
import { db } from "../db/index.ts";
import { corridasInIngesta } from "../db/schema.ts";

import { INTENTOS_MAXIMOS_BARRIDO, MINUTOS_DE_TIMEOUT_BARRIDO } from "./config.ts";
import { procesarCorrida } from "./extractor.ts";

/**
 * El barrido de reencolado — task 009 §8, condición de Alex: "el job solo
 * reencola, nunca escribe hechos". Lo llama `pg_cron` vía `pg_net` cada 5
 * minutos (migración `022`, task 022 A.8).
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ CORRE SIN `Alcance`
 * ---------------------------------------------------------------------------
 * No hay sesión de usuario detrás de un cron. Lo que este módulo escribe antes
 * de reencolar —el estado `error` cuando se agotan los intentos— es telemetría
 * de la cola, no un hecho financiero; task 009 lo sanciona explícitamente:
 * "mientras solo reencole... no escribe hechos y puede vivir sin Alcance". La
 * escritura de hechos reales (`ingesta.renglones`) sigue pasando por
 * `insertarEn()` dentro de `procesarCorrida()`, que sí resuelve su propio
 * `Alcance` desde `documentos.subido_por` — el barrido no se lo salta, solo no
 * lo necesita para SU parte.
 *
 * ---------------------------------------------------------------------------
 * 🚨 Ya NO escribe `intentos`/`ultimo_intento_en` antes de llamar a
 * `procesarCorrida()` — cambió en el task 022 Fase B
 * ---------------------------------------------------------------------------
 * La versión anterior lo hacía aquí, antes de invocar. Con el candado de
 * concurrencia real viviendo en `reclamarCorrida()` (dentro de
 * `extractor.ts`), ese pre-escribir se había vuelto contraproducente: dejaba
 * la fila "fresca" —`ultimo_intento_en` recién puesto— antes de que el claim
 * de `procesarCorrida()` pudiera evaluar si de verdad seguía atorada, así que
 * el propio barrido se habría negado a sí mismo el permiso de tomarla. Ahora
 * el único punto que decide "esta corrida se puede tomar" es el `UPDATE ...
 * WHERE ... RETURNING` de `reclamarCorrida()`; este módulo solo selecciona
 * candidatas (lectura) y decide el caso terminal de intentos agotados.
 *
 * ✅ Probado en producción el 3-sep-2026 (task 026, Fase 3): la 022 aplicada,
 * el job corriendo cada 5 minutos, y una corrida forzada a `pendiente` con
 * `ultimo_intento_en` de hace una hora reencolada y terminada por
 * `procesarCorrida()` en el siguiente tick (`intentos = 1`).
 */

export type ResultadoBarrido = {
  readonly encontradas: number;
  readonly reencoladas: number;
  readonly marcadasEnError: number;
};

export async function correrBarrido(): Promise<ResultadoBarrido> {
  const limite = new Date(Date.now() - MINUTOS_DE_TIMEOUT_BARRIDO * 60_000).toISOString();

  const atoradas = await db
    .select({ id: corridasInIngesta.id, intentos: corridasInIngesta.intentos })
    .from(corridasInIngesta)
    .where(
      and(
        inArray(corridasInIngesta.estado, ["pendiente", "extrayendo"]),
        sql`(${corridasInIngesta.ultimoIntentoEn} is null or ${corridasInIngesta.ultimoIntentoEn} < ${limite})`,
      ),
    );

  let reencoladas = 0;
  let marcadasEnError = 0;

  for (const corrida of atoradas) {
    if (corrida.intentos >= INTENTOS_MAXIMOS_BARRIDO) {
      // El `estado in (...)` no es defensivo de más: entre el `select` de
      // arriba y este `update` cabe que otra invocación —la directa de Fase
      // B, o este mismo barrido en un tick anterior que todavía no
      // terminaba— haya reclamado la corrida y esté progresando de verdad.
      // Sin el filtro, este `update` la mandaría a `error` por encima de un
      // trabajo en curso, basado en una lectura que ya no es cierta.
      const marcada = await db
        .update(corridasInIngesta)
        .set({
          estado: "error",
          errorTexto: `Se alcanzó el máximo de ${INTENTOS_MAXIMOS_BARRIDO} intentos sin terminar.`,
        })
        .where(
          and(
            eq(corridasInIngesta.id, corrida.id),
            inArray(corridasInIngesta.estado, ["pendiente", "extrayendo"]),
          ),
        )
        .returning({ id: corridasInIngesta.id });

      if (marcada.length > 0) marcadasEnError++;
      continue;
    }

    try {
      // Se espera cada una, secuencial: el barrido corre poco seguido (cada 5
      // min) y no hay muchas corridas atoradas a la vez en este volumen de
      // cliente. Disparar sin esperar arriesgaría que Vercel corte el trabajo
      // al responder la petición antes de que `procesarCorrida` termine.
      //
      // `procesarCorrida()` decide por su cuenta, con `reclamarCorrida()`, si
      // esta corrida sigue de verdad disponible — puede que ya no lo esté, y
      // en ese caso vuelve con `ok: false` sin haber tocado nada. Eso no es
      // un fallo del barrido, así que no cuenta como "marcada en error"; solo
      // se cuenta como reencolada la que el barrido intentó, gane o no la
      // carrera.
      await procesarCorrida(corrida.id);
      reencoladas++;
    } catch (error) {
      // No se relanza: una corrida que falla no debe tumbar el barrido de las
      // demás. El siguiente barrido decide si reintenta o la manda a error,
      // con `intentos` actualizado por el propio claim si llegó a tomarla.
      console.error(`[ingesta:barrido] corrida ${corrida.id} falló`, error);
    }
  }

  return { encontradas: atoradas.length, reencoladas, marcadasEnError };
}
