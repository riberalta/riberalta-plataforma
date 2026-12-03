-- =============================================================================
-- 010 · Privilegios
-- =============================================================================
-- RLS decide QUÉ FILAS ve cada quien. Los GRANT deciden QUÉ TABLAS puede tocar
-- siquiera. Son controles distintos y los dos tienen que estar versionados: si
-- los privilegios viven solo en la consola de Supabase, nadie puede revisarlos
-- en un diff y se van desincronizando entre ambientes sin que se note.
--
-- Roles de Supabase:
--   anon           visitante sin sesión. Aquí no tiene nada que hacer: no hay
--                  registro abierto ni superficie pública.
--   authenticated  usuario con sesión. Es el rol de la app y del asistente
--                  conversacional. Todo lo que toca pasa por RLS.
--   service_role   evita RLS. Solo para la carga histórica y el trabajo de
--                  sistema (crons). Nunca se expone al navegador.
-- =============================================================================

-- Los roles solo existen en Supabase. En un Postgres de prueba se crean para
-- que la migración corra igual y los privilegios se puedan verificar.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Punto de partida: negar todo
-- -----------------------------------------------------------------------------
revoke all on schema canonico, ingesta, lectura from public;
revoke all on all tables    in schema canonico, ingesta, lectura from public;
revoke all on all functions in schema canonico from public;

-- -----------------------------------------------------------------------------
-- authenticated: la app y el asistente
-- -----------------------------------------------------------------------------
grant usage on schema canonico, ingesta, lectura to authenticated;

grant select, insert, update, delete on all tables in schema canonico to authenticated;
grant select, insert, update, delete on all tables in schema ingesta  to authenticated;
grant select                          on all tables in schema lectura to authenticated;

-- La capa de lectura es de lectura. Escribir una vista no tiene sentido y
-- dejarlo abierto es superficie de ataque gratis.
revoke insert, update, delete on all tables in schema lectura from authenticated;

grant usage on all sequences in schema canonico, ingesta to authenticated;

-- Funciones: se otorgan en bloque, no una por una.
--
-- Una lista explícita se ve más segura y es lo contrario: cada función nueva
-- que alguien agregue queda sin permiso, y el síntoma es un "permission denied"
-- dentro de una política de RLS — que se manifiesta como filas que desaparecen,
-- no como un error claro. Ya pasó con `es_personal_interno`.
--
-- El bloque es seguro porque el control real no está en el GRANT: toda función
-- SECURITY DEFINER de este esquema verifica tenant y rol en su propio cuerpo.
-- Poder llamarla no es poder usarla.
grant execute on all functions in schema canonico to authenticated;

-- Las funciones de alcance las necesita cualquier sesión para que RLS opere:
-- org_actual, rol_actual, proyectos_visibles, puede_ver_costos,
-- es_personal_interno, es_conexion_de_sistema, norm, fecha_de_serial_excel.
-- `cerrar_version` también queda otorgada: escribe hechos financieros, pero
-- rechaza cualquier registro fuera del tenant y del rol del llamante (ver 006).

-- Lo que sí se revoca explícitamente, por si algún día se agrega:
-- nada por ahora. Cuando exista una función que deba ser solo de sistema,
-- va aquí con su REVOKE y su razón.

-- -----------------------------------------------------------------------------
-- anon: nada
-- -----------------------------------------------------------------------------
-- Sin registro abierto y sin superficie pública, un visitante sin sesión no
-- tiene ninguna razón para alcanzar estos esquemas. Si algún día se publica un
-- catálogo de disponibilidad, entra por una vista dedicada y explícita, no
-- abriendo el esquema.

-- -----------------------------------------------------------------------------
-- service_role: carga histórica y trabajo de sistema
-- -----------------------------------------------------------------------------
grant usage on schema canonico, ingesta, lectura to service_role;
grant all on all tables    in schema canonico, ingesta, lectura to service_role;
grant all on all sequences in schema canonico, ingesta to service_role;
grant execute on all functions in schema canonico to service_role;

-- -----------------------------------------------------------------------------
-- Objetos futuros
-- -----------------------------------------------------------------------------
-- Sin esto, la próxima tabla que alguien agregue nace sin privilegios y el
-- síntoma es un "permission denied" que se resuelve a manotazos en producción.
alter default privileges in schema canonico, ingesta
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema lectura
  grant select on tables to authenticated;
alter default privileges in schema canonico, ingesta, lectura
  grant all on tables to service_role;

comment on schema lectura is
  'Solo lectura para la aplicación. Toda métrica se computa aquí; nada se almacena.';
