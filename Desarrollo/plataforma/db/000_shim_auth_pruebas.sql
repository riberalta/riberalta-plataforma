-- =============================================================================
-- 000 · Shim de auth · SOLO PARA PRUEBAS LOCALES
-- =============================================================================
-- En Supabase, el esquema `auth` y la función `auth.uid()` ya existen. Este
-- archivo los simula para poder correr el esquema completo en un Postgres
-- limpio y verificar que compila sin depender de una instancia de Supabase.
--
-- NO se aplica en producción. La migración real arranca en 001.
-- =============================================================================

create schema if not exists auth;

create table if not exists auth.users (
  id    uuid primary key default gen_random_uuid(),
  email text
);

-- En Supabase esto lee el JWT de la petición. Aquí lee una variable de sesión,
-- lo que además permite probar las políticas de RLS: basta con
--   set local request.jwt.claim.sub = '<uuid del usuario>';
-- para consultar como ese usuario.
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
