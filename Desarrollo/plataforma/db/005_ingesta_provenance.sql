-- =============================================================================
-- 005 · Ingesta: documentos, perfiles de mapeo, corridas y staging
-- =============================================================================
-- La tesis del producto: sumar un formato nuevo (o un cliente nuevo) debe ser
-- CONFIGURACIÓN, no código. Por eso el mapeo de "columna del Excel de la
-- contadora" a "campo canónico" es un dato versionado, no un script.
--
-- El flujo completo:
--   documento (el archivo que llegó)
--     -> corrida de ingesta (un intento de procesarlo con un perfil)
--        -> renglones en staging (crudos + propuesta de mapeo + confianza)
--           -> revisión humana
--              -> promoción a las tablas canónicas (con provenance)
--
-- La confianza del extractor vive AQUÍ, en staging. Nunca llega al hecho
-- canónico: un hecho promovido es un hecho aprobado, sin asteriscos.
-- =============================================================================

create type ingesta.tipo_documento as enum (
  'excel', 'pdf_contrato', 'pdf_estado_cuenta', 'pdf_factura',
  'pdf_licencia', 'imagen', 'otro'
);

create table ingesta.documentos (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid references canonico.proyectos(id) on delete cascade,
  tipo             ingesta.tipo_documento not null,
  nombre_archivo   text not null,
  ruta_storage     text,               -- bucket de Supabase Storage
  hash_sha256      text,               -- idempotencia: el mismo archivo no se procesa dos veces
  bytes            bigint,
  subido_por       uuid references canonico.usuarios(id) on delete set null,
  subido_en        timestamptz not null default now(),
  metadata         jsonb not null default '{}'::jsonb
);

create unique index documentos_hash_uk
  on ingesta.documentos (organizacion_id, hash_sha256)
  where hash_sha256 is not null;

comment on table ingesta.documentos is
  'Todo archivo que entró al sistema. Es el ancla de la trazabilidad: cada cifra canónica apunta aquí.';

-- -----------------------------------------------------------------------------
-- Perfiles de mapeo
-- -----------------------------------------------------------------------------
-- Un perfil se identifica por (tenant, tipo de fuente, firma del layout). La
-- firma del layout es el hash de los encabezados: si la contadora manda el mismo
-- Excel el mes que entra, se reconoce solo y se aplica el mismo mapeo sin
-- intervención. Si cambia las columnas, la firma no coincide y se pide revisión
-- en vez de importar basura en silencio.
--
-- `definicion` (jsonb) contiene, por hoja de origen:
--   { destino, llave_negocio, columnas: {col_fuente -> campo_canonico},
--     transformaciones: [...], ruteo: [...] , filtros: [...] }
-- Ver ingesta/mapping_profiles/ahuehuetes_v1.json para el ejemplar real.
-- -----------------------------------------------------------------------------
create table ingesta.perfiles_mapeo (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  nombre           text not null,
  tipo_fuente      ingesta.tipo_documento not null,
  firma_layout     text,               -- hash de encabezados normalizados
  version          int  not null default 1,
  definicion       jsonb not null,
  aprobado_por     uuid references canonico.usuarios(id) on delete set null,
  aprobado_en      timestamptz,
  activo           boolean not null default true,
  creado_en        timestamptz not null default now(),
  unique (organizacion_id, nombre, version)
);

create index on ingesta.perfiles_mapeo (organizacion_id, firma_layout) where activo;

comment on table ingesta.perfiles_mapeo is
  'El mapeo es dato versionado, no código. Esto es lo que vuelve el onboarding configuración y no un proyecto.';

-- -----------------------------------------------------------------------------
-- Reglas de ruteo por valor
-- -----------------------------------------------------------------------------
-- El caso que motiva esta tabla: en el consolidado de Ahuehuetes, la columna
-- "Partida" mezcla partidas de gasto reales con movimientos que no son gasto
-- ("Aportaciones de Capital", "Retorno de Capital", "Traspasos Internos"). Sumar
-- la columna completa da $415,532,373.30; el P&L reporta $254,076,484.16. La
-- diferencia son exactamente esos tres conceptos.
--
-- La respuesta correcta no es limpiar el archivo a mano cada mes, sino declarar
-- que ciertos valores de la columna fuente se rutean a OTRA tabla destino. La
-- contadora sigue capturando como quiera; el ruteo es del sistema.
-- -----------------------------------------------------------------------------
create table ingesta.reglas_ruteo (
  id                 uuid primary key default gen_random_uuid(),
  organizacion_id    uuid not null references canonico.organizaciones(id) on delete cascade,
  perfil_id          uuid not null references ingesta.perfiles_mapeo(id) on delete cascade,
  hoja               text not null,
  columna            text not null,
  valor_norm         text not null,       -- valor normalizado que dispara la regla
  destino            text not null,       -- tabla canónica destino
  nota               text,
  creado_en          timestamptz not null default now(),
  unique (perfil_id, hoja, columna, valor_norm)
);

comment on table ingesta.reglas_ruteo is
  'Redirige renglones por valor de una columna. Separa capital y traspasos del gasto operativo.';

-- -----------------------------------------------------------------------------
-- Corridas de ingesta
-- -----------------------------------------------------------------------------
create type ingesta.estado_corrida as enum (
  'pendiente', 'extrayendo', 'en_revision', 'promovida', 'rechazada', 'error'
);

create table ingesta.corridas (
  id                uuid primary key default gen_random_uuid(),
  organizacion_id   uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id       uuid references canonico.proyectos(id) on delete cascade,
  documento_id      uuid not null references ingesta.documentos(id) on delete cascade,
  perfil_id         uuid references ingesta.perfiles_mapeo(id) on delete set null,
  estado            ingesta.estado_corrida not null default 'pendiente',
  renglones_leidos  int not null default 0,
  renglones_ok      int not null default 0,
  renglones_duda    int not null default 0,
  error_texto       text,
  iniciada_en       timestamptz not null default now(),
  terminada_en      timestamptz,
  promovida_por     uuid references canonico.usuarios(id) on delete set null,
  promovida_en      timestamptz
);

create index on ingesta.corridas (organizacion_id, estado);

-- -----------------------------------------------------------------------------
-- Staging
-- -----------------------------------------------------------------------------
-- Un renglón por renglón de origen. Guarda el crudo tal cual llegó (para poder
-- reprocesar sin volver a leer el archivo) y la propuesta canónica del mapeo.
-- Aquí sí vive la confianza y aquí es donde el humano corrige antes de promover.
-- -----------------------------------------------------------------------------
create table ingesta.renglones (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  corrida_id       uuid not null references ingesta.corridas(id) on delete cascade,
  hoja             text,
  fila             int,
  crudo            jsonb not null,
  propuesta        jsonb not null,
  destino          text not null,
  business_key     text,
  confianza        numeric(4,3) check (confianza between 0 and 1),
  estado           text not null default 'propuesto'
                     check (estado in ('propuesto','aprobado','corregido','descartado','promovido')),
  motivo_duda      text,
  revisado_por     uuid references canonico.usuarios(id) on delete set null,
  revisado_en      timestamptz,
  creado_en        timestamptz not null default now()
);

create index on ingesta.renglones (corrida_id, estado);
create index on ingesta.renglones (organizacion_id, business_key);

comment on column ingesta.renglones.confianza is
  'Vive solo aquí. Un hecho canónico promovido no lleva confianza: ya fue aprobado.';

-- -----------------------------------------------------------------------------
-- Cierre de la dependencia circular con 004
-- -----------------------------------------------------------------------------
-- unidades_venta declara sus columnas de provenance sin FK porque este esquema
-- se crea después (ingesta.documentos apunta a canonico.proyectos). Aquí se
-- amarran.
-- -----------------------------------------------------------------------------
alter table canonico.unidades_venta
  add constraint unidades_venta_documento_fk
    foreign key (documento_id) references ingesta.documentos(id) on delete set null,
  add constraint unidades_venta_perfil_fk
    foreign key (perfil_id) references ingesta.perfiles_mapeo(id) on delete set null;
