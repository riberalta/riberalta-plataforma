import { defineConfig } from "drizzle-kit";

/**
 * Configuración de `drizzle-kit` — task 019.
 *
 * **Drizzle NO es dueño del esquema de este proyecto.** La fuente de verdad son
 * los archivos SQL numerados de `Desarrollo/plataforma/db/`, aplicados con
 * `db/aplicar.sh` y registrados en `db/NUMERACION.md`. El motivo no es apego:
 * el esquema lo comparten la aplicación **y el ETL en Python**, y
 * `drizzle-kit generate` no sabe nada de ese segundo consumidor.
 *
 * Por eso aquí solo se usa **`drizzle-kit pull`** (introspección). `generate`,
 * `push` y `migrate` no se corren nunca contra esta base: reclamarían la
 * propiedad del esquema y romperían el protocolo de la sección 7 del
 * `task_template.md`.
 *
 * Se corre con `npm run db:pull`, que carga `.env.local` con `--env-file`.
 */
export default defineConfig({
  dialect: "postgresql",

  // Salida de `pull`: el esquema generado vive junto al cliente que lo usa.
  out: "./lib/db",
  schema: "./lib/db/schema.ts",

  /**
   * Introspección por el **session pooler (5432)**, no por el de transacción.
   * `pull` recorre el catálogo con consultas que asumen una sesión estable;
   * el modo transacción (6543) es para la app, no para esta herramienta.
   */
  dbCredentials: {
    url: requerido("DATABASE_URL_INTROSPECCION"),
  },

  /**
   * `public` no lleva nada en este proyecto: las 29 tablas están en `canonico`
   * e `ingesta`, y las 13 vistas de métricas en `lectura`.
   *
   * `auth` se queda fuera, y no por preferencia: **incluirlo genera TypeScript
   * que no compila.** drizzle-kit 0.31.10 emite los defaults de cadena vacía de
   * las columnas de `auth.users` como `.default(')` —literal sin cerrar— y el
   * archivo revienta en veinte lugares. Verificado el 10-ago-2026.
   *
   * El precio de dejarlo fuera es que `canonico.usuarios` tiene una llave
   * foránea a `auth.users` y la introspección la emite igual, apuntando a un
   * símbolo inexistente. Lo resuelve `lib/db/normalizar-pull.mjs`, que corre
   * dentro de `npm run db:pull`. Ver ahí el detalle.
   */
  schemaFilter: ["canonico", "ingesta", "lectura"],

  // El esquema es snake_case en SQL y camelCase en TypeScript.
  casing: "snake_case",

  verbose: true,
  strict: true,
});

/**
 * Falla al arrancar y no a medio `pull`. Un `undefined` que se cuela en la
 * cadena de conexión produce un error de red críptico veinte segundos después.
 */
function requerido(nombre: string): string {
  const valor = process.env[nombre];

  if (!valor) {
    throw new Error(
      `Falta ${nombre}. Está en ~/.config/riberalta/.env.produccion como ` +
        `SUPABASE_DB_URL; cópiala a .env.local. Corre con \`npm run db:pull\`, ` +
        `que es lo que carga .env.local.`,
    );
  }

  return valor;
}
