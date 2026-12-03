-- =============================================================================
-- 002 · Tenancy, usuarios y acceso por proyecto
-- =============================================================================
-- La plataforma es multi-tenant desde el día uno: Agentik opera una sola
-- instancia y cada desarrolladora es una `organizacion` aislada por RLS.
-- El acceso se scopea a dos niveles:
--   1. organización (a qué tenant perteneces),
--   2. proyecto (qué proyectos de ese tenant ves y con qué rol).
-- El segundo nivel es lo que permite el agente de inversionistas: acceso de
-- solo lectura a un proyecto, sin ver márgenes ni egresos.
-- =============================================================================

create table canonico.organizaciones (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null,
  slug            text not null unique,
  rfc             text,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now()
);

comment on table canonico.organizaciones is 'El tenant. Una desarrolladora inmobiliaria.';

-- -----------------------------------------------------------------------------
-- Perfil de usuario, colgado de auth.users de Supabase.
-- Un usuario pertenece a exactamente una organización.
-- -----------------------------------------------------------------------------
create type canonico.rol_organizacion as enum (
  'owner',     -- dueño del tenant, todo
  'admin',     -- administra usuarios y catálogos
  'editor',    -- captura y aprueba hechos
  'viewer',    -- lectura de todos los proyectos del tenant
  'agente'     -- identidad no-humana (bot de Telegram, asistente)
);

create table canonico.usuarios (
  id              uuid primary key references auth.users(id) on delete cascade,
  organizacion_id uuid not null references canonico.organizaciones(id) on delete restrict,
  nombre          text not null,
  email           text not null,
  rol             canonico.rol_organizacion not null default 'viewer',
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now()
);

create index on canonico.usuarios (organizacion_id);

comment on table canonico.usuarios is
  'Perfil de aplicación ligado a auth.users. El rol aquí es el techo; proyecto_acceso lo acota.';

-- -----------------------------------------------------------------------------
-- RBAC scoped por proyecto.
-- Ausencia de renglón = sin acceso, salvo que el rol de organización sea
-- owner/admin (que ven todo el tenant). Ver 008_rls.sql.
-- -----------------------------------------------------------------------------
create type canonico.rol_proyecto as enum (
  'editor',        -- captura y aprueba
  'viewer',        -- lectura completa, incluidos egresos y márgenes
  'inversionista'  -- lectura restringida: avance, ventas, inventario. Sin costos.
);

create table canonico.proyecto_acceso (
  id           uuid primary key default gen_random_uuid(),
  usuario_id   uuid not null references canonico.usuarios(id) on delete cascade,
  proyecto_id  uuid not null,  -- FK se agrega en 004, tras crear proyectos
  rol          canonico.rol_proyecto not null default 'viewer',
  creado_en    timestamptz not null default now(),
  unique (usuario_id, proyecto_id)
);

create index on canonico.proyecto_acceso (proyecto_id);

comment on table canonico.proyecto_acceso is
  'Qué usuario ve qué proyecto y con qué rol. El rol inversionista nunca ve costos.';

-- -----------------------------------------------------------------------------
-- Helpers de RLS. SECURITY DEFINER para poder leer canonico.usuarios sin
-- recursión de políticas.
-- -----------------------------------------------------------------------------
create or replace function canonico.org_actual()
returns uuid
language sql
stable
security definer
set search_path = canonico, public
as $$
  select organizacion_id from canonico.usuarios where id = auth.uid();
$$;

create or replace function canonico.rol_actual()
returns canonico.rol_organizacion
language sql
stable
security definer
set search_path = canonico, public
as $$
  select rol from canonico.usuarios where id = auth.uid();
$$;

-- Las otras dos funciones de alcance, `proyectos_visibles()` y
-- `puede_ver_costos()`, viven al inicio de 008_rls.sql: consultan
-- canonico.proyectos, que no existe hasta 004, y Postgres valida el cuerpo de
-- una función SQL al crearla.

create trigger t_org_actualizado
  before update on canonico.organizaciones
  for each row execute function canonico.tocar_actualizado_en();

create trigger t_usuarios_actualizado
  before update on canonico.usuarios
  for each row execute function canonico.tocar_actualizado_en();
