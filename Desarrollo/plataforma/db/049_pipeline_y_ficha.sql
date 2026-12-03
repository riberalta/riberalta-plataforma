-- =============================================================================
-- 049 · Pipeline de proyectos y ficha del proyecto
-- =============================================================================
--
-- Task 065, 26-nov-2026. Riberalta da de alta sus proyectos sin Agentik
-- (llamada del 13-nov): un proyecto puede nacer como prospecto de
-- underwriting, pausarse, descartarse con su motivo y revivir sin perder nada.
--
-- Esta migración:
--   1. `canonico.estatus_pipeline` + tres columnas en `canonico.proyectos`.
--      Los proyectos que ya existen quedan `activo` (el default): nada de lo
--      que hoy se ve cambia.
--   2. `canonico.proyecto_estatus_historial`: quién movió el estatus, de qué
--      a qué, cuándo y por qué. Append-only.
--   3. `canonico.proyecto_ficha`: la ficha del proyecto (superficie, m²,
--      presupuesto, fechas clave…), UN DATO POR RENGLÓN y con su origen
--      (regla 3): manual, o leído de un documento con página y cita.
--      Append-only: el vigente de cada campo es el renglón más reciente;
--      corregir es insertar otro, así queda la historia de cada dato.
--
-- Regla 2: la ficha guarda lo que el desarrollador declara (presupuesto,
-- margen OBJETIVO), nunca una métrica calculada. El margen real se sigue
-- computando en `lectura.*`.
--
-- Las dos tablas nuevas tienen `organizacion_id` y `proyecto_id`, así que las
-- acotan las puertas de `lib/db/alcance.ts`; llevan sus políticas RLS
-- mientras la 018 no se aplique (CLAUDE.md, "Cambios al esquema", paso 5).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Estatus de pipeline en el proyecto
-- -----------------------------------------------------------------------------
create type canonico.estatus_pipeline as enum ('prospecto', 'en_pausa', 'descartado', 'activo');

alter table canonico.proyectos
  add column estatus_pipeline canonico.estatus_pipeline not null default 'activo',
  add column motivo_estatus text,
  add column estatus_cambiado_en timestamptz;

alter table canonico.proyectos
  add constraint proyectos_descartado_con_motivo
    check (estatus_pipeline <> 'descartado' or nullif(btrim(motivo_estatus), '') is not null);

comment on column canonico.proyectos.estatus_pipeline is
  'prospecto = en evaluación (underwriting); en_pausa; descartado (exige motivo); activo = en marcha, entra al portafolio. Task 065.';
comment on column canonico.proyectos.motivo_estatus is
  'Por qué está en su estatus actual. Obligatorio para descartado. La historia completa vive en proyecto_estatus_historial.';

-- -----------------------------------------------------------------------------
-- 2. Bitácora de estatus
-- -----------------------------------------------------------------------------
create table canonico.proyecto_estatus_historial (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid not null references canonico.proyectos(id) on delete cascade,
  de               canonico.estatus_pipeline,
  a                canonico.estatus_pipeline not null,
  motivo           text,
  usuario_id       uuid references canonico.usuarios(id) on delete set null,
  creado_en        timestamptz not null default now()
);

create index proyecto_estatus_historial_proyecto_idx
  on canonico.proyecto_estatus_historial (proyecto_id, creado_en desc);

comment on table canonico.proyecto_estatus_historial is
  'Cada cambio de estatus de pipeline de un proyecto (task 065). de = null en el alta. Append-only.';

-- -----------------------------------------------------------------------------
-- 3. Ficha del proyecto
-- -----------------------------------------------------------------------------
create table canonico.proyecto_ficha (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid not null references canonico.proyectos(id) on delete cascade,
  campo            text not null check (campo in (
                     'direccion', 'colonia', 'municipio', 'estado',
                     'superficie_terreno_m2', 'm2_construibles', 'm2_vendibles', 'niveles', 'numero_unidades',
                     'precio_m2', 'costo_terreno', 'forma_adquisicion', 'presupuesto_obra',
                     'fecha_compra_terreno', 'fecha_inicio_obra', 'fecha_entrega',
                     'arquitecto', 'socios', 'margen_objetivo_pct', 'notas'
                   )),
  -- `null` = el dato se borró a propósito (sigue siendo un renglón con autor).
  valor            text,
  origen           text not null check (origen in ('manual', 'documento')),
  documento_id     uuid references ingesta.documentos(id) on delete set null,
  pagina           int check (pagina is null or pagina >= 1),
  cita             text,
  registrado_por   uuid references canonico.usuarios(id) on delete set null,
  registrado_en    timestamptz not null default now(),
  constraint proyecto_ficha_documento_con_fuente
    check (origen <> 'documento' or documento_id is not null)
);

create index proyecto_ficha_vigente_idx
  on canonico.proyecto_ficha (proyecto_id, campo, registrado_en desc);

comment on table canonico.proyecto_ficha is
  'Ficha del proyecto, un dato por renglón con su origen (regla 3). Append-only: el vigente por campo es el más reciente. Task 065.';

-- -----------------------------------------------------------------------------
-- 4. RLS (defensa en profundidad; la frontera real es lib/db/alcance.ts)
-- -----------------------------------------------------------------------------
alter table canonico.proyecto_estatus_historial enable row level security;
alter table canonico.proyecto_estatus_historial force row level security;
alter table canonico.proyecto_ficha enable row level security;
alter table canonico.proyecto_ficha force row level security;

create policy proyecto_estatus_historial_lectura on canonico.proyecto_estatus_historial
  for select using (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
  );
create policy proyecto_estatus_historial_insercion on canonico.proyecto_estatus_historial
  for insert with check (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin')
  );

create policy proyecto_ficha_lectura on canonico.proyecto_ficha
  for select using (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
  );
create policy proyecto_ficha_insercion on canonico.proyecto_ficha
  for insert with check (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );

commit;
