-- =============================================================================
-- 003 · Catálogos: partidas, cuentas, terceros
-- =============================================================================
-- Los catálogos son por organización, no globales: cada desarrolladora nombra
-- sus partidas a su manera. Se siembran desde una plantilla localizada a México
-- (seeds/partidas_mx.csv) y luego cada tenant las adapta.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Catálogo de partidas (chart of accounts)
-- -----------------------------------------------------------------------------
-- Estructura estándar de la industria, partidas localizadas a México.
-- Jerárquico de dos niveles: grupo -> partida. El grupo se modela como una
-- partida con `padre_id is null`.
--
-- IMPORTANTE: este catálogo contiene EXCLUSIVAMENTE conceptos que afectan el
-- resultado del proyecto. Las aportaciones de capital, los retornos a socios y
-- los traspasos entre cuentas propias NO son partidas de gasto y no viven aquí;
-- tienen tablas propias (ver 006_capital.sql). El consolidado de Ahuehuetes los
-- traía mezclados como partidas y esa mezcla es justo lo que descuadraba el
-- reporte: separarlos reproduce el P&L al centavo.
-- -----------------------------------------------------------------------------
create type canonico.naturaleza_partida as enum (
  'terreno',
  'costo_duro',        -- obra, materiales, mano de obra
  'costo_blando',      -- estudios, proyectos, trámites, legales, administración
  'comercializacion',  -- marketing, ventas, comisiones
  'financiamiento',    -- intereses, comisiones bancarias
  'operacion',         -- OPEX del activo estabilizado (fase futura)
  'otro'
);

create table canonico.partidas (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  padre_id         uuid references canonico.partidas(id) on delete restrict,
  codigo           text not null,
  nombre           text not null,
  naturaleza       canonico.naturaleza_partida not null default 'otro',
  -- 'registro' = contabilidad de gestión (como la lleva la desarrolladora),
  -- 'fiscal'   = como la agrupa la contadora para efectos fiscales.
  -- Un gasto puede llevar ambas clasificaciones; conciliar las dos vistas es
  -- uno de los dolores declarados por el cliente.
  ambito           text not null default 'registro'
                     check (ambito in ('registro', 'fiscal')),
  orden            int  not null default 0,
  activo           boolean not null default true,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  unique (organizacion_id, ambito, codigo)
);

create index on canonico.partidas (organizacion_id, ambito);
create index on canonico.partidas (padre_id);
create unique index partidas_nombre_norm_uk
  on canonico.partidas (organizacion_id, ambito, canonico.norm(nombre));

comment on table canonico.partidas is
  'Catálogo de cuentas. Solo conceptos que afectan resultado; capital y traspasos van aparte.';

-- -----------------------------------------------------------------------------
-- Cuentas de tesorería
-- -----------------------------------------------------------------------------
-- El consolidado de Ahuehuetes trae 15 valores distintos en la columna
-- "Pago_en" para lo que en realidad son menos cuentas: "Cib 3122" y
-- "Santander 3122" son la misma, "Des AHE"/"Des Ahe"/"Desarrollos AHE"
-- también. Por eso la tabla de alias: la captura humana nunca es consistente y
-- normalizarla en el ETL a mano no escala.
-- -----------------------------------------------------------------------------
create type canonico.tipo_cuenta as enum (
  'bancaria', 'efectivo', 'fideicomiso', 'terceros'
);

create table canonico.cuentas (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  nombre           text not null,
  tipo             canonico.tipo_cuenta not null default 'bancaria',
  banco            text,
  ultimos_digitos  text,
  moneda           char(3) not null default 'MXN',
  activo           boolean not null default true,
  creado_en        timestamptz not null default now(),
  unique (organizacion_id, nombre)
);

create table canonico.cuenta_alias (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  cuenta_id        uuid not null references canonico.cuentas(id) on delete cascade,
  alias            text not null,
  alias_norm       text generated always as (canonico.norm(alias)) stored,
  creado_en        timestamptz not null default now()
);

create unique index cuenta_alias_uk
  on canonico.cuenta_alias (organizacion_id, alias_norm);

comment on table canonico.cuenta_alias is
  'Cómo escribe cada capturista el nombre de una cuenta. Resuelve "Cib 3122" = "Santander 3122".';

-- -----------------------------------------------------------------------------
-- Terceros: un solo catálogo de partes
-- -----------------------------------------------------------------------------
-- Compradores, proveedores, socios, brokers y dependencias son la misma clase
-- de cosa (una contraparte con la que hay dinero de por medio). Un catálogo
-- único evita duplicar a la misma persona que es socio y comprador a la vez
-- (pasa en Ahuehuetes: Alfonso Portilla aparece de ambos lados).
-- -----------------------------------------------------------------------------
create table canonico.terceros (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  nombre           text not null,
  nombre_norm      text generated always as (canonico.norm(nombre)) stored,
  es_cliente       boolean not null default false,
  es_proveedor     boolean not null default false,
  es_socio         boolean not null default false,
  es_broker        boolean not null default false,
  rfc              text,
  email            text,
  telefono         text,
  notas            text,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now()
);

create unique index terceros_nombre_uk
  on canonico.terceros (organizacion_id, nombre_norm);
create index terceros_trgm
  on canonico.terceros using gin (nombre_norm gin_trgm_ops);

comment on table canonico.terceros is
  'Contrapartes: compradores, proveedores, socios, brokers, dependencias. Catálogo único.';
comment on index canonico.terceros_trgm is
  'Matching difuso para deduplicar nombres capturados con variantes ("Ivonne Zaga Charua" / "Charúa").';

create trigger t_partidas_actualizado
  before update on canonico.partidas
  for each row execute function canonico.tocar_actualizado_en();

create trigger t_terceros_actualizado
  before update on canonico.terceros
  for each row execute function canonico.tocar_actualizado_en();
