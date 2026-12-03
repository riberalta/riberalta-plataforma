import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

/**
 * Cliente Drizzle contra Postgres — task 019.
 *
 * ---------------------------------------------------------------------------
 * 🚨 ESTE MÓDULO EVITA RLS POR COMPLETO
 * ---------------------------------------------------------------------------
 * Conecta con el rol `postgres`, que tiene `rolbypassrls = true`. Eso significa
 * que **ninguna política de la base filtra estas consultas**, y que las 13
 * vistas de `lectura.*` —que no llevan filtro propio y descansaban en
 * `security_invoker`— devuelven aquí **todas las organizaciones**.
 *
 * Por eso ninguna consulta de producto sale directo de este archivo. Todas
 * pasan por `lib/db/alcance.ts`, que aplica la frontera de organización y la de
 * proyecto como `where` explícito. El tipo `Alcance` existe justamente para que
 * saltarse ese paso no compile.
 *
 * Si estás a punto de importar `db` fuera de `lib/queries/` o de
 * `app/actions/`, es casi seguro que estás abriendo una fuga entre tenants.
 * ---------------------------------------------------------------------------
 *
 * `import "server-only"` hace que un import accidental desde un componente
 * cliente reviente en build. La cadena de conexión es de administrador sobre
 * datos con PII real de compradores; que llegue al bundle del navegador es el
 * peor resultado posible de este task, y un error de build es barato comparado
 * con descubrirlo en producción.
 */

const url = process.env.DATABASE_URL;

if (!url) {
  throw new Error(
    "Falta DATABASE_URL. Sale de SUPABASE_DB_URL en " +
      "~/.config/riberalta/.env.produccion, con el puerto cambiado a 6543 " +
      "(transaction pooler). Nunca con prefijo NEXT_PUBLIC_.",
  );
}

/**
 * `prepare: false` **no es opcional** con el pooler de Supavisor en modo
 * transacción (6543): ahí cada consulta puede caer en una conexión física
 * distinta, y un prepared statement declarado en una no existe en la siguiente.
 *
 * El síntoma cuando falta es engañoso: en local, con conexión directa, todo
 * funciona; en Vercel falla de forma intermitente con "prepared statement
 * s1 does not exist". Es el error clásico de este montaje.
 */
const cliente = postgres(url, {
  prepare: false,

  /**
   * ⚠️ **`max: 1` era un error, y costó 4× en cada pantalla.**
   *
   * El razonamiento original —"el pooling de verdad lo hace Supavisor, así que
   * una conexión por instancia basta"— vale para un modelo donde cada petición
   * hace una consulta. **Este no es ese modelo.** Las páginas están escritas con
   * `Promise.all` justamente porque cada consulta cuesta ~240 ms de ida y vuelta
   * al pooler, y pagar eso una vez en vez de cuatro es la diferencia entre una
   * pantalla viva y una lenta. Con PostgREST cada consulta era una petición HTTP
   * independiente y el paralelismo era real; con un pool de uno, hacen cola.
   *
   * Medido el 10-ago-2026 sobre las cuatro consultas de la página de egresos:
   *
   *   max: 1  →  963 ms   (la suma: 240+293+240+241)
   *   max: 3  →  490 ms
   *   max: 5  →  245 ms   (el máximo, o sea paralelismo real)
   *   max: 10 →  250 ms   (no aporta nada más)
   *
   * Cinco cubre el `Promise.all` más ancho de la aplicación —cuatro consultas en
   * la página de egresos— con un hueco de sobra. Subirlo más solo aparta cupo
   * del pooler sin ganar nada. Si algún día una pantalla pide más de cinco a la
   * vez, este número sube con ella y esta tabla se vuelve a medir.
   */
  max: 5,

  /**
   * Cierra las conexiones ociosas en vez de dejarlas colgadas ocupando cupo del
   * pooler mientras la función serverless espera a que la congelen.
   */
  idle_timeout: 20,
});

export const db = drizzle(cliente);
