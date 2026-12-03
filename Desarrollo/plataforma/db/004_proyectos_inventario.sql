-- =============================================================================
-- 004 · Proyectos, supuestos, inventario, obra y licencias
-- =============================================================================

create type canonico.tipo_proyecto as enum (
  'residencial', 'oficinas', 'hotel', 'comercial', 'industrial', 'usos_mixtos'
);

create type canonico.fase_ciclo as enum (
  'preinversion', 'desarrollo', 'comercializacion', 'estabilizado', 'cerrado'
);

create table canonico.proyectos (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  nombre           text not null,
  slug             text not null,
  tipo             canonico.tipo_proyecto not null default 'residencial',
  fase             canonico.fase_ciclo not null default 'desarrollo',
  ubicacion        text,
  fecha_inicio     date,
  fecha_cierre     date,
  moneda           char(3) not null default 'MXN',
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  unique (organizacion_id, slug)
);

comment on column canonico.proyectos.fase is
  'Permite que el mismo registro cargue la historia de desarrollo y la de operación estabilizada.';
comment on table canonico.proyectos is
  'Sin métricas almacenadas: unidades_total, precio_promedio, NOI y margen son vistas.';

-- La FK de proyecto_acceso se difiere hasta aquí porque proyectos se crea después.
alter table canonico.proyecto_acceso
  add constraint proyecto_acceso_proyecto_fk
  foreign key (proyecto_id) references canonico.proyectos(id) on delete cascade;

-- -----------------------------------------------------------------------------
-- Supuestos del modelo financiero, versionados
-- -----------------------------------------------------------------------------
-- Cap rate de salida, factor exterior, meta de ventas, múltiplo objetivo, hurdle.
-- Van versionados porque la pregunta útil no es "cuál es la meta" sino "con qué
-- meta corrimos el reporte de febrero". Cambiar un supuesto no borra historia.
-- -----------------------------------------------------------------------------
create table canonico.supuestos_proyecto (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id     uuid not null references canonico.proyectos(id) on delete cascade,
  clave           text not null,
  valor           numeric(18,6) not null,
  unidad          text,                -- 'pct' | 'mxn' | 'x' | 'm2'
  nota            text,
  -- bitemporal
  vigente_desde   date not null default current_date,
  vigente_hasta   date,
  conocido_desde  timestamptz not null default now(),
  conocido_hasta  timestamptz,
  reemplaza_a     uuid references canonico.supuestos_proyecto(id),
  cerrado_por     uuid
);

create unique index supuestos_vigente_uk
  on canonico.supuestos_proyecto (proyecto_id, clave)
  where conocido_hasta is null and vigente_hasta is null;

comment on table canonico.supuestos_proyecto is
  'Parámetros del modelo (cap_rate_salida, meta_ventas, multiplo_objetivo, hurdle_anual). Bitemporal.';

-- -----------------------------------------------------------------------------
-- Inventario: unidad física vs unidad de venta
-- -----------------------------------------------------------------------------
-- Ahuehuetes obliga a separarlas. "PB-03 y PB-04" es un solo renglón de venta
-- que cubre dos departamentos físicos; igual "PH-03 y PH-04". Si se modela una
-- sola tabla, o se pierde la unidad física (y con ella los m2 y el avance de
-- obra) o se duplica el contrato de venta. Son 30 renglones de venta sobre 32
-- unidades físicas.
-- -----------------------------------------------------------------------------
create type canonico.tipo_unidad as enum (
  'departamento', 'casa', 'local', 'oficina', 'bodega', 'cajon', 'lote'
);

create table canonico.unidades (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid not null references canonico.proyectos(id) on delete cascade,
  etiqueta         text not null,          -- 'PB-03'
  tipo             canonico.tipo_unidad not null default 'departamento',
  nivel            text,
  m2_interior      numeric(12,4),
  m2_exterior      numeric(12,4),
  m2_escriturado   numeric(12,4),
  creado_en        timestamptz not null default now(),
  unique (proyecto_id, etiqueta)
);

comment on table canonico.unidades is 'La unidad física. Lo que existe en el plano.';

create type canonico.estatus_venta as enum (
  'disponible', 'apartada', 'vendida', 'escriturada', 'finiquitada', 'cancelada'
);

create type canonico.canal_venta as enum ('propia', 'broker');

create table canonico.unidades_venta (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid not null references canonico.proyectos(id) on delete cascade,
  etiqueta         text not null,          -- 'PB-03 y PB-04'
  cliente_id       uuid references canonico.terceros(id) on delete set null,
  precio_lista     numeric(18,6),
  estatus          canonico.estatus_venta not null default 'disponible',
  canal            canonico.canal_venta,
  fecha_venta      date,
  fecha_escritura  date,
  nota_legal       text,
  -- provenance: el precio de lista es una cifra que el cliente va a cuestionar,
  -- así que también tiene que poder rastrearse a su celda de origen.
  -- Las llaves foráneas a ingesta se agregan en 005: ese esquema depende de
  -- proyectos, así que no puede crearse antes que este archivo.
  origen           text not null default 'manual'
                     check (origen in ('excel','pdf','manual','reconstruido','api')),
  documento_id     uuid,
  fuente_ref       jsonb,
  perfil_id        uuid,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  unique (proyecto_id, etiqueta)
);

comment on table canonico.unidades_venta is
  'Lo que se contrata. Puede cubrir una o varias unidades físicas. Sin columnas derivadas: cobrado y por cobrar son vistas.';
comment on column canonico.unidades_venta.precio_lista is
  'numeric(18,6): el consolidado lo deriva de m2 x precio_m2 y arrastra decimales. Se conserva para cuadrar al centavo.';

create table canonico.unidad_venta_componente (
  unidad_venta_id  uuid not null references canonico.unidades_venta(id) on delete cascade,
  unidad_id        uuid not null references canonico.unidades(id) on delete restrict,
  primary key (unidad_venta_id, unidad_id)
);

comment on table canonico.unidad_venta_componente is
  'Puente. Resuelve las unidades fusionadas sin duplicar contrato ni perder m2.';

-- -----------------------------------------------------------------------------
-- Avance de obra (físico, no monetario)
-- -----------------------------------------------------------------------------
create table canonico.avance_obra (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid not null references canonico.proyectos(id) on delete cascade,
  concepto         text not null,
  nivel            text,
  porcentaje       numeric(5,2) not null check (porcentaje between 0 and 100),
  fecha_corte      date not null,
  gasto_id         uuid,   -- estimación asociada; FK en 005
  nota             text,
  creado_en        timestamptz not null default now()
);

create index on canonico.avance_obra (proyecto_id, fecha_corte);

comment on table canonico.avance_obra is
  'Avance físico. Se mantiene separado del gasto: pagar 60% de obra no significa 60% construido.';

-- -----------------------------------------------------------------------------
-- Licencias y permisos
-- -----------------------------------------------------------------------------
-- Dolor declarado por el cliente: se enteran de un vencimiento una semana tarde.
-- El valor está en fecha_vencimiento + responsable + recordatorio, no en el
-- expediente.
-- -----------------------------------------------------------------------------
create type canonico.estatus_licencia as enum (
  'no_iniciado', 'en_tramite', 'vigente', 'por_vencer', 'vencida', 'no_aplica'
);

create table canonico.licencias (
  id                 uuid primary key default gen_random_uuid(),
  organizacion_id    uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id        uuid not null references canonico.proyectos(id) on delete cascade,
  nombre             text not null,
  dependencia        text,
  folio              text,
  estatus            canonico.estatus_licencia not null default 'no_iniciado',
  fecha_solicitud    date,
  fecha_obtencion    date,
  fecha_vencimiento  date,
  responsable_id     uuid references canonico.usuarios(id) on delete set null,
  recordatorio_dias  int not null default 30,
  costo              numeric(18,2),
  nota               text,
  creado_en          timestamptz not null default now(),
  actualizado_en     timestamptz not null default now()
);

create index on canonico.licencias (proyecto_id, fecha_vencimiento);

create trigger t_proyectos_actualizado
  before update on canonico.proyectos
  for each row execute function canonico.tocar_actualizado_en();

create trigger t_unidades_venta_actualizado
  before update on canonico.unidades_venta
  for each row execute function canonico.tocar_actualizado_en();

create trigger t_licencias_actualizado
  before update on canonico.licencias
  for each row execute function canonico.tocar_actualizado_en();
