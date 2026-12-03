-- =============================================================================
-- 001 · Extensiones y convenciones base
-- Plataforma Riberalta · modelo canónico Fase 1
-- =============================================================================
-- Convenciones que rigen todo el esquema:
--   · Toda tabla lleva `organizacion_id` (tenant) y RLS activo. Ver 008_rls.sql.
--   · Los hechos financieros llevan provenance (de qué documento/celda salieron)
--     y, cuando aplica, versionado bitemporal. Ver 005_dinero.sql.
--   · Dinero de flujo (lo que se pagó o se cobró): numeric(18,2). No hay
--     fracciones de centavo en un movimiento real.
--   · Precios de lista y valuaciones: numeric(18,6). El consolidado del cliente
--     los deriva de fórmula (m2 x precio_m2) y arrastra hasta 6 decimales; se
--     conserva la precisión para que la validación cuadre al centavo.
--   · Las métricas (margen, por cobrar, % vendido) NUNCA se almacenan. Son
--     vistas. Ver 009_vistas_lectura.sql.
-- =============================================================================

-- `if not exists` respeta la instalación previa: en Supabase varias de estas ya
-- vienen puestas y algunas viven en el esquema `extensions`. Por eso las
-- funciones que dependen de ellas fijan su search_path (ver `norm` más abajo)
-- en vez de asumir dónde quedaron.
create extension if not exists "pgcrypto";      -- gen_random_uuid()
create extension if not exists "vector";        -- pgvector, RAG de documentos
create extension if not exists "unaccent";      -- normalización de nombres
create extension if not exists "pg_trgm";       -- matching difuso de catálogos

-- -----------------------------------------------------------------------------
-- Esquema propio: mantiene el canónico separado de `public` (que Supabase usa
-- para storage/auth helpers) y facilita conceder permisos por bloque.
-- -----------------------------------------------------------------------------
create schema if not exists canonico;
create schema if not exists ingesta;
create schema if not exists lectura;

comment on schema canonico is 'Hechos y catálogos canónicos. Fuente de verdad procesada.';
comment on schema ingesta  is 'Staging, perfiles de mapeo y trazabilidad de documentos fuente.';
comment on schema lectura  is 'Vistas y funciones de lectura. Toda métrica se computa aquí.';

-- -----------------------------------------------------------------------------
-- Normalización de texto para llaves de negocio y matching de catálogos.
-- Inmutable para poder usarse en índices.
-- -----------------------------------------------------------------------------
-- El `set search_path` no es opcional aquí. Esta función se usa dentro de
-- índices y de columnas generadas, y en esos contextos Postgres no resuelve los
-- nombres con el search_path de la sesión. Sin fijarlo, `unaccent` deja de
-- encontrarse y la migración falla en cascada — pasó al aplicar contra Supabase,
-- donde parte de las extensiones viven en el esquema `extensions`.
--
-- Se incluyen los tres esquemas donde puede estar: `public` en un Postgres
-- vanilla, `extensions` en Supabase, y `pg_catalog` para las funciones base.
create or replace function canonico.norm(txt text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog, public, extensions
as $$
  select nullif(
           regexp_replace(
             lower(unaccent(coalesce(txt, ''))),
             '\s+', ' ', 'g'
           ),
           ''
         )::text;
$$;

comment on function canonico.norm is
  'Minúsculas, sin acentos, espacios colapsados. Base de llaves de negocio y de alias de catálogo.';

-- -----------------------------------------------------------------------------
-- Serial de Excel -> date. El consolidado del cliente entrega fechas como
-- número (base 1899-12-30, convención de Excel/LibreOffice).
-- -----------------------------------------------------------------------------
create or replace function canonico.fecha_de_serial_excel(serial numeric)
returns date
language sql
immutable
parallel safe
as $$
  select case
           when serial is null or serial <= 0 then null
           else (date '1899-12-30' + (serial::int))
         end;
$$;

comment on function canonico.fecha_de_serial_excel is
  'Convierte el serial de fecha de Excel a date. Base 1899-12-30.';

-- -----------------------------------------------------------------------------
-- Timestamps de auditoría: trigger reusable.
-- -----------------------------------------------------------------------------
create or replace function canonico.tocar_actualizado_en()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;
