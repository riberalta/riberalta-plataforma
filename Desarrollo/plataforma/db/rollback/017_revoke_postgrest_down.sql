-- =============================================================================
-- Rollback de 017 · Reabre PostgREST devolviendo los privilegios de la 010
-- =============================================================================
-- 🚨 **Este archivo es la póliza del task 019.** Si la conexión por Drizzle
-- falla en producción —el pooler, el límite de conexiones, un despliegue malo—,
-- correr esto devuelve la aplicación a leer por PostgREST, que es como funcionó
-- hasta el 10-ago-2026.
--
-- Para que esa vuelta atrás sirva de algo, la aplicación tendría que volver a
-- una versión anterior a la Fase 3 del task 019. Es decir: **este rollback es
-- necesario pero no suficiente**, y quien lo corra tiene que saberlo. Sin el
-- código viejo, reabrir los privilegios no arregla nada; simplemente vuelve a
-- exponer los esquemas.
--
-- -----------------------------------------------------------------------------
-- Es un espejo de la 010, no una reconstrucción aproximada
-- -----------------------------------------------------------------------------
-- Cada línea de aquí corresponde a una de `010_grants.sql`. Si algún día la 010
-- cambia, esto cambia con ella — y si no, la vuelta atrás restituye un estado
-- que no es el que había, que es la peor clase de rollback: el que parece que
-- funcionó.
--
-- No se restituye nada de `service_role` ni de `postgres` porque la 017 no les
-- quitó nada.
-- =============================================================================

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
-- authenticated: la app y el asistente, tal como los dejó la 010
-- -----------------------------------------------------------------------------
grant usage on schema canonico, ingesta, lectura to authenticated;

grant select, insert, update, delete on all tables in schema canonico to authenticated;
grant select, insert, update, delete on all tables in schema ingesta  to authenticated;
grant select                         on all tables in schema lectura  to authenticated;

-- La capa de lectura es de lectura. Igual que en la 010: se otorga y se recorta,
-- para que el `grant` de arriba pueda seguir siendo en bloque.
revoke insert, update, delete on all tables in schema lectura from authenticated;

grant usage on all sequences in schema canonico, ingesta to authenticated;

-- En bloque y no una por una, por la misma razón que la 010: una lista explícita
-- deja sin permiso a cada función nueva, y el síntoma es un "permission denied"
-- DENTRO de una política de RLS — o sea, filas que desaparecen en vez de un
-- error claro. Ya pasó con `es_personal_interno`.
grant execute on all functions in schema canonico to authenticated;

-- -----------------------------------------------------------------------------
-- anon: nada, igual que en la 010
-- -----------------------------------------------------------------------------
-- No se le devuelve nada porque nunca tuvo nada. Sin registro abierto y sin
-- superficie pública, un visitante sin sesión no tiene por qué alcanzar estos
-- esquemas.

-- -----------------------------------------------------------------------------
-- Objetos futuros
-- -----------------------------------------------------------------------------
alter default privileges in schema canonico, ingesta
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema lectura
  grant select on tables to authenticated;

comment on schema lectura is
  'Solo lectura para la aplicación. Toda métrica se computa aquí; nada se almacena.';
