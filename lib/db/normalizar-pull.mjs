/**
 * Normalizador de lo que deja `drizzle-kit pull` — task 019.
 *
 * Corre dentro de `npm run db:pull`, después de la introspección. No edita el
 * esquema a mano: aplica tres transformaciones deterministas y repetibles sobre
 * un artefacto derivado, que es distinto. Si mañana se regenera, esto vuelve a
 * correr y produce lo mismo.
 *
 * ---------------------------------------------------------------------------
 * Transformación 1 — el encabezado de advertencia
 * ---------------------------------------------------------------------------
 * `schema.ts` es artefacto derivado, no fuente de verdad. El día que alguien lo
 * edite a mano en vez de regenerarlo, empieza a mentir sin avisar. El
 * encabezado se lo dice a quien lo abra.
 *
 * ---------------------------------------------------------------------------
 * Transformación 2 — la referencia colgada a `auth.users`
 * ---------------------------------------------------------------------------
 * `canonico.usuarios.id` tiene una llave foránea a `auth.users.id`. La
 * introspección la emite siempre, pero `auth` está fuera del `schemaFilter` de
 * `drizzle.config.ts`, así que el símbolo referenciado no se genera: `schema.ts`
 * usa `users` y `relations.ts` importa `usersInAuth`, y ninguno de los dos
 * existe. El resultado es un `npm run typecheck` en rojo.
 *
 * **Meter `auth` al filtro NO es la salida.** drizzle-kit 0.31.10 emite los
 * defaults de cadena vacía de `auth.users` como `.default(')` —literal sin
 * cerrar— y el archivo deja de ser TypeScript válido en veinte lugares.
 * Verificado el 10-ago-2026.
 *
 * Así que se declara aquí el mínimo indispensable: la tabla `auth.users` con su
 * `id`, que es la única columna que la llave foránea necesita. La aplicación no
 * consulta `auth` —la identidad la resuelve `@supabase/ssr`— y este stub no es
 * una invitación a que empiece.
 */

import { readFileSync, writeFileSync } from "node:fs";

const RUTA = new URL("./schema.ts", import.meta.url);

/** Marca de idempotencia: si ya está, el archivo ya pasó por aquí. */
const MARCA = "// <<< normalizar-pull.mjs";

const ENCABEZADO = `// ${"=".repeat(75)}
// ARCHIVO GENERADO — NO LO EDITES A MANO
// ${"=".repeat(75)}
//
// Lo produce \`npm run db:pull\` por introspección de la base. La fuente de
// verdad del esquema son los archivos SQL numerados de
// Desarrollo/plataforma/db/, registrados en db/NUMERACION.md.
//
// Drizzle es cliente de consulta, NO dueño del esquema: el esquema lo comparten
// esta aplicación y el ETL en Python, y un esquema con dos dueños es un esquema
// sin dueño. Nunca corras \`drizzle-kit generate\`, \`push\` ni \`migrate\`
// contra esta base — la introspección trajo también las 114 políticas de RLS y
// las 13 vistas con su cuerpo SQL, así que Drizzle cree que las gobierna.
//
// Cambio al esquema = archivo SQL numerado nuevo + rollback + \`npm run db:pull\`.
//
// 🚨 Consultar estas tablas por \`lib/db/index.ts\` EVITA RLS. Toda consulta de
// producto pasa por lib/db/alcance.ts. Ver el task 019 §8.
// ${"=".repeat(75)}

`;

const STUB_AUTH = `

${MARCA}
/**
 * \`auth.users\` de Supabase, declarada al mínimo: solo \`id\`, que es lo único
 * que necesita la llave foránea de \`canonico.usuarios\`. Ver el encabezado de
 * lib/db/normalizar-pull.mjs para por qué no sale de la introspección.
 *
 * No la consultes. La identidad la resuelve @supabase/ssr, no Drizzle.
 */
export const usersInAuth = auth.table("users", {
\tid: uuid().primaryKey().notNull(),
});

/** Alias: el esquema generado referencia \`users\` a secas en la llave foránea. */
const users = usersInAuth;
`;

/**
 * ---------------------------------------------------------------------------
 * Transformación 3 — el ciclo de tipos entre `documentos` y `unidades_venta`
 * ---------------------------------------------------------------------------
 * La base tiene dos llaves foráneas que apuntan al revés una de la otra, y las
 * dos son legítimas:
 *
 *   canonico.unidades_venta.documento_id  → ingesta.documentos.id
 *       "de qué archivo salió esta unidad" — provenance, regla 3 del proyecto,
 *       desde la migración 004.
 *
 *   ingesta.documentos.unidad_venta_id    → canonico.unidades_venta.id
 *       "a qué unidad pertenece este archivo" — el expediente, migración 014.
 *
 * En SQL eso no es problema. En TypeScript sí: cada `const` referencia al otro
 * dentro de su propio inicializador y `tsc` no puede inferir ninguno de los dos
 * (TS7022 y TS7024). No es un defecto del esquema; es una limitación de la
 * inferencia.
 *
 * Se rompe el ciclo quitando UNA de las dos declaraciones del archivo generado.
 * **Eso no toca la base ni cambia el comportamiento de ninguna consulta:** las
 * llaves foráneas declaradas aquí solo las usa `drizzle-kit generate` y `push`,
 * que en este proyecto **no se corren nunca** (Decisión 5 del task 019 — Drizzle
 * es cliente de consulta, no dueño del esquema). La restricción sigue viva en
 * Postgres, que es donde importa.
 *
 * Se quita la del expediente y no la de provenance porque es la más nueva y la
 * de menor alcance.
 */
const FK_CICLICA =
  /\tforeignKey\(\{\n\t\t\tcolumns: \[table\.unidadVentaId\],\n\t\t\tforeignColumns: \[unidadesVentaInCanonico\.id\],\n\t\t\tname: "documentos_unidad_venta_id_fkey"\n\t\t\}\)\.onDelete\("cascade"\),\n/;

const original = readFileSync(RUTA, "utf8");

if (original.includes(MARCA)) {
  console.log("schema.ts ya estaba normalizado, no se toca.");
  process.exit(0);
}

/**
 * `pgSchema` ya viene importado por el generado (lo usa para canonico, ingesta
 * y lectura), pero el objeto `auth` no existe: hay que declararlo. Se inserta
 * junto a los otros tres para que quede a la vista y no al final.
 */
const conAuth = original.replace(
  /^(export const lectura = pgSchema\("lectura"\);\n)/m,
  '$1export const auth = pgSchema("auth");\n',
);

if (conAuth === original) {
  console.error(
    "No encontré dónde declarar el esquema `auth`. La forma del archivo " +
      "generado cambió: revisa normalizar-pull.mjs contra la salida de " +
      "drizzle-kit antes de seguir.",
  );
  process.exit(1);
}

if (!FK_CICLICA.test(conAuth)) {
  console.error(
    "No encontré la llave foránea cíclica de documentos.unidad_venta_id. O la " +
      "migración 014 se revirtió —y entonces esto sobra— o la forma del archivo " +
      "generado cambió. Revisa normalizar-pull.mjs contra la salida de " +
      "drizzle-kit antes de seguir.",
  );
  process.exit(1);
}

const sinCiclo = conAuth.replace(FK_CICLICA, "");

writeFileSync(RUTA, ENCABEZADO + sinCiclo + STUB_AUTH);

console.log(
  "schema.ts normalizado: encabezado, stub de auth.users y ciclo de FK roto.",
);
