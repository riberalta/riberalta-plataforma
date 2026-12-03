-- =============================================================================
-- 017 · Cerrar PostgREST como API de datos
-- =============================================================================
-- Sale del task 019, que movió la autorización de RLS a TypeScript. Desde la
-- Fase 3, la aplicación entera consulta por Drizzle con una conexión directa a
-- Postgres: `grep -rn '.schema("' app lib components` sale vacío. Nadie usa ya
-- la API REST para leer datos.
--
-- Esta migración le quita a `anon` y `authenticated` todo privilegio sobre
-- `canonico`, `ingesta` y `lectura`. Como PostgREST consulta con esos roles, la
-- API deja de devolver una sola fila de esos esquemas.
--
-- -----------------------------------------------------------------------------
-- Por qué el REVOKE y no confiar en RLS
-- -----------------------------------------------------------------------------
-- Un `revoke` falla en la capa de PRIVILEGIOS, antes de llegar a RLS. No depende
-- de que ninguna política siga en pie, y por eso puede aplicarse hoy y dejar la
-- 018 —el `drop policy`— para cuando esto lleve tiempo funcionando.
--
-- Beneficio lateral que vale por sí solo: **desaparece la deuda del task 002**.
-- Hasta hoy, guardar cualquier cosa en Settings → API de Supabase borra la
-- exposición de `canonico` y `lectura`, y la aplicación deja de leer sin aviso.
-- Cuando los esquemas ya no son alcanzables por PostgREST, esa palanca deja de
-- poder romper nada.
--
-- -----------------------------------------------------------------------------
-- 🚨 Lo que esta migración NO toca, y por qué
-- -----------------------------------------------------------------------------
--   service_role   Lo necesita el ETL: `etl_consolidado.py:579` emite la carga
--                  para correrse "con service_role o superusuario". Revocárselo
--                  rompería la carga histórica sin cerrar ninguna puerta, porque
--                  esa llave nunca se expone al navegador.
--
--   postgres       Es el dueño de las tablas y es con quien conecta la
--                  aplicación (`lib/db/index.ts`). Un dueño conserva sus
--                  privilegios; esto no lo alcanza.
--
--   auth           Supabase Auth sigue siendo el proveedor de identidad. Lo que
--                  deja de usarse es PostgREST como API de DATOS, no la sesión.
--                  `getUser()` tiene que seguir funcionando.
--
--   public         No tiene nada. La 010 ya lo dejó vacío.
--
-- -----------------------------------------------------------------------------
-- El camino de vuelta
-- -----------------------------------------------------------------------------
-- `rollback/017_revoke_postgrest_down.sql` es un espejo de la 010 y restituye
-- exactamente lo que ella otorga. **Es el camino de vuelta si la conexión por
-- Drizzle falla en producción**, así que se prueba el ciclo completo antes de
-- aplicar esto a una base con datos del cliente.
-- =============================================================================

-- Los roles solo existen en Supabase. En un Postgres de prueba la 010 los crea;
-- si por lo que sea no están, esto no debe reventar la serie.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Privilegios sobre los objetos que ya existen
-- -----------------------------------------------------------------------------
revoke all on all tables    in schema canonico, ingesta, lectura from anon, authenticated;
revoke all on all sequences in schema canonico, ingesta, lectura from anon, authenticated;
revoke all on all functions in schema canonico, ingesta, lectura from anon, authenticated;

-- `usage` sobre el esquema es lo que de verdad cierra la puerta: sin él, ni
-- siquiera se puede nombrar un objeto de adentro, exista o no el privilegio
-- sobre la tabla.
revoke usage on schema canonico, ingesta, lectura from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Objetos futuros
-- -----------------------------------------------------------------------------
-- Sin esto, la próxima tabla o vista que alguien cree nacería otorgada a
-- `authenticated` por los `alter default privileges` de la 010, y la puerta se
-- reabriría sola sin que nadie lo notara. Es el modo de falla silencioso de esta
-- migración y va cerrado explícitamente.
--
-- ⚠️ `alter default privileges` solo afecta a los objetos que cree el rol que lo
-- ejecuta. La 010 los estableció con el mismo rol que aplica esta, así que se
-- revierten; si algún día alguien crea objetos con otro rol, hay que repetirlo
-- para ese rol.
alter default privileges in schema canonico, ingesta, lectura
  revoke all on tables from anon, authenticated;
alter default privileges in schema canonico, ingesta, lectura
  revoke all on sequences from anon, authenticated;
alter default privileges in schema canonico
  revoke all on functions from anon, authenticated;

comment on schema lectura is
  'Solo lectura, y solo para el servidor. Desde la 017 no es alcanzable por PostgREST: la aplicación consulta por Drizzle y la frontera de alcance vive en lib/db/alcance.ts (task 019).';
