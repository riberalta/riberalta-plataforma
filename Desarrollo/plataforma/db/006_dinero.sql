-- =============================================================================
-- 006 · Hechos financieros: gastos, presupuesto, cobranza, comisiones
-- =============================================================================
-- Dos convenciones se repiten en este archivo a propósito, sin abstraerlas:
--
-- PROVENANCE (en todo hecho promovido desde un documento)
--   origen        de dónde salió: 'excel' | 'pdf' | 'manual' | 'reconstruido'
--   documento_id  el archivo
--   fuente_ref    jsonb {hoja, fila, columna} — la celda exacta
--   perfil_id     con qué versión del mapeo se interpretó
--   business_key  identidad estable del hecho (idempotencia y supersede)
--
-- BITEMPORAL (en hechos que se corrigen o reproyectan)
--   vigente_desde/hasta    tiempo del negocio: desde cuándo es cierto
--   conocido_desde/hasta   tiempo del sistema: desde cuándo lo supimos
--   reemplaza_a            linaje
--   Corregir nunca es UPDATE destructivo: se cierra la versión y se inserta otra.
--   Así "por qué el reporte de marzo decía otra cosa" tiene respuesta.
--
-- Las tablas de eventos puros (un pago que entró) NO son bitemporales: un pago
-- recibido no se reproyecta, se cancela y se registra otro.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Gastos (egresos operativos)
-- -----------------------------------------------------------------------------
-- Solo lo que afecta resultado. Aportaciones de socios, retornos y traspasos
-- entre cuentas propias NO entran aquí (ver 007_capital.sql). Con esa separación
-- la suma de esta tabla reproduce el Total Egresos del P&L de Ahuehuetes al
-- centavo: $254,076,484.16.
-- -----------------------------------------------------------------------------
create table canonico.gastos (
  id                  uuid primary key default gen_random_uuid(),
  organizacion_id     uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id         uuid not null references canonico.proyectos(id) on delete cascade,
  partida_id          uuid not null references canonico.partidas(id) on delete restrict,
  partida_fiscal_id   uuid references canonico.partidas(id) on delete restrict,
  cuenta_id           uuid references canonico.cuentas(id) on delete set null,
  beneficiario_id     uuid references canonico.terceros(id) on delete set null,
  concepto            text,
  monto               numeric(18,2) not null,
  fecha               date not null,
  forma_pago          text check (forma_pago in ('efectivo','transferencia','cheque','tarjeta','otro')),
  folio               text,               -- referencia del capturista (columnas FTE/PDA del consolidado)
  nota                text,
  -- provenance
  origen              text not null default 'manual'
                        check (origen in ('excel','pdf','manual','reconstruido','api')),
  documento_id        uuid references ingesta.documentos(id) on delete set null,
  fuente_ref          jsonb,
  perfil_id           uuid references ingesta.perfiles_mapeo(id) on delete set null,
  business_key        text not null,
  -- bitemporal
  vigente_desde       date not null default current_date,
  vigente_hasta       date,
  conocido_desde      timestamptz not null default now(),
  conocido_hasta      timestamptz,
  reemplaza_a         uuid references canonico.gastos(id),
  cerrado_por         uuid,   -- quién cerró esta versión (canonico.cerrar_version)
  creado_por          uuid references canonico.usuarios(id) on delete set null
);

create unique index gastos_vigente_uk
  on canonico.gastos (proyecto_id, business_key)
  where conocido_hasta is null and vigente_hasta is null;
create index on canonico.gastos (proyecto_id, fecha);
create index on canonico.gastos (partida_id);
create index on canonico.gastos (documento_id);

comment on column canonico.gastos.partida_fiscal_id is
  'Clasificación fiscal paralela. Permite conciliar contabilidad de gestión contra la fiscal, que es donde el cliente reporta fricción.';
comment on column canonico.gastos.folio is
  'Referencia del capturista. En el consolidado de Ahuehuetes son las columnas FTE y PDA, cuyo significado está pendiente de confirmar con el cliente.';

-- El avance de obra puede colgar de una estimación pagada.
alter table canonico.avance_obra
  add constraint avance_obra_gasto_fk
  foreign key (gasto_id) references canonico.gastos(id) on delete set null;

-- -----------------------------------------------------------------------------
-- Presupuesto (baseline por partida, versionado)
-- -----------------------------------------------------------------------------
-- El real contra presupuesto es el corazón del valor prometido. Va bitemporal
-- porque un presupuesto se reproyecta a media obra y hay que poder comparar
-- contra el baseline original Y contra el vigente.
-- -----------------------------------------------------------------------------
create table canonico.presupuesto (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid not null references canonico.proyectos(id) on delete cascade,
  partida_id       uuid not null references canonico.partidas(id) on delete restrict,
  etiqueta_version text not null default 'baseline',   -- 'baseline' | 'reproyeccion_2024q3'
  monto            numeric(18,2) not null,
  nota             text,
  origen           text not null default 'manual',
  documento_id     uuid references ingesta.documentos(id) on delete set null,
  fuente_ref       jsonb,
  business_key     text not null,
  vigente_desde    date not null default current_date,
  vigente_hasta    date,
  conocido_desde   timestamptz not null default now(),
  conocido_hasta   timestamptz,
  reemplaza_a      uuid references canonico.presupuesto(id),
  cerrado_por      uuid
);

create unique index presupuesto_vigente_uk
  on canonico.presupuesto (proyecto_id, business_key)
  where conocido_hasta is null and vigente_hasta is null;

comment on table canonico.presupuesto is
  'Pendiente de insumo: el consolidado de Ahuehuetes no trae baseline por partida. Está solicitado al cliente.';

-- -----------------------------------------------------------------------------
-- Cobranza: plan contra realidad
-- -----------------------------------------------------------------------------
-- Dos tablas, no un booleano "pagado". Lo programado y lo recibido son cosas
-- distintas que se reprograman de forma independiente; la vista de cobranza es
-- un join, no un flag.
-- -----------------------------------------------------------------------------
create type canonico.concepto_cobro as enum (
  'apartado', 'anticipo', 'mensualidad', 'finiquito', 'escrituracion', 'otro'
);

create table canonico.plan_pagos (
  id                uuid primary key default gen_random_uuid(),
  organizacion_id   uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id       uuid not null references canonico.proyectos(id) on delete cascade,
  unidad_venta_id   uuid not null references canonico.unidades_venta(id) on delete cascade,
  cliente_id        uuid references canonico.terceros(id) on delete set null,
  concepto          canonico.concepto_cobro not null default 'mensualidad',
  numero_pago       int,
  monto             numeric(18,2) not null,
  fecha_programada  date not null,
  origen            text not null default 'manual',
  documento_id      uuid references ingesta.documentos(id) on delete set null,
  fuente_ref        jsonb,
  business_key      text not null,
  vigente_desde     date not null default current_date,
  vigente_hasta     date,
  conocido_desde    timestamptz not null default now(),
  conocido_hasta    timestamptz,
  reemplaza_a       uuid references canonico.plan_pagos(id),
  cerrado_por       uuid
);

create unique index plan_pagos_vigente_uk
  on canonico.plan_pagos (proyecto_id, business_key)
  where conocido_hasta is null and vigente_hasta is null;
create index on canonico.plan_pagos (unidad_venta_id, fecha_programada);

comment on table canonico.plan_pagos is
  'Cobranza programada. Pendiente de insumo: el plan pactado por contrato no viene en el consolidado.';

create table canonico.pagos_recibidos (
  id                uuid primary key default gen_random_uuid(),
  organizacion_id   uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id       uuid not null references canonico.proyectos(id) on delete cascade,
  unidad_venta_id   uuid references canonico.unidades_venta(id) on delete set null,
  cliente_id        uuid references canonico.terceros(id) on delete set null,
  plan_pago_id      uuid references canonico.plan_pagos(id) on delete set null,
  concepto          canonico.concepto_cobro not null default 'mensualidad',
  monto             numeric(18,2) not null,
  fecha_recibido    date not null,
  forma_pago        text check (forma_pago in ('efectivo','transferencia','cheque','tarjeta','otro')),
  cuenta_id         uuid references canonico.cuentas(id) on delete set null,
  canal             canonico.canal_venta,
  cancelado         boolean not null default false,
  nota              text,
  origen            text not null default 'manual'
                      check (origen in ('excel','pdf','manual','reconstruido','api')),
  documento_id      uuid references ingesta.documentos(id) on delete set null,
  fuente_ref        jsonb,
  perfil_id         uuid references ingesta.perfiles_mapeo(id) on delete set null,
  business_key      text not null,
  creado_en         timestamptz not null default now(),
  creado_por        uuid references canonico.usuarios(id) on delete set null
);

create unique index pagos_recibidos_uk
  on canonico.pagos_recibidos (proyecto_id, business_key);
create index on canonico.pagos_recibidos (unidad_venta_id, fecha_recibido);
create index on canonico.pagos_recibidos (proyecto_id, fecha_recibido);

comment on column canonico.pagos_recibidos.unidad_venta_id is
  'Nulo cuando el cobro no está aplicado a una unidad. En Ahuehuetes 4 renglones vienen como General/Averiguar; se dejan sin aplicar en vez de forzarlos.';

-- -----------------------------------------------------------------------------
-- Comisiones a brokers
-- -----------------------------------------------------------------------------
-- Se modelan aparte del gasto genérico porque cuelgan de la unidad vendida y
-- tienen ciclo propio (devengada al firmar, pagada después). El gasto contable
-- correspondiente se liga con gasto_id cuando existe.
-- -----------------------------------------------------------------------------
create table canonico.comisiones (
  id                uuid primary key default gen_random_uuid(),
  organizacion_id   uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id       uuid not null references canonico.proyectos(id) on delete cascade,
  unidad_venta_id   uuid not null references canonico.unidades_venta(id) on delete cascade,
  broker_id         uuid references canonico.terceros(id) on delete set null,
  base_calculo      numeric(18,6) not null,
  porcentaje        numeric(6,4),
  monto             numeric(18,2) not null,
  pagada            boolean not null default false,
  fecha_pago        date,
  gasto_id          uuid references canonico.gastos(id) on delete set null,
  origen            text not null default 'manual'
                      check (origen in ('excel','pdf','manual','reconstruido','api')),
  documento_id      uuid references ingesta.documentos(id) on delete set null,
  fuente_ref        jsonb,
  business_key      text not null,
  nota              text,
  creado_en         timestamptz not null default now(),
  unique (proyecto_id, business_key)
);

comment on table canonico.comisiones is
  'En Ahuehuetes llegan con origen=reconstruido: el propio archivo advierte que el broker y el 3% son supuestos, no fuente.';

-- -----------------------------------------------------------------------------
-- Supersede: cerrar la versión vigente de un hecho bitemporal
-- -----------------------------------------------------------------------------
-- Es SECURITY DEFINER porque escribe sobre tablas con RLS forzado. Eso la
-- convierte en la superficie más peligrosa del esquema: corre con los
-- privilegios del dueño, que en Supabase suele tener BYPASSRLS. Por lo tanto
-- la autorización tiene que estar DENTRO del cuerpo — RLS no la va a proteger.
--
-- Sin esa verificación, cualquier usuario autenticado (incluido un
-- inversionista, que ni siquiera puede leer `gastos`) podría invalidar un hecho
-- financiero de OTRO tenant con solo conocer su uuid. Y el asistente
-- conversacional opera con el JWT del usuario, así que la función queda al
-- alcance de un prompt.
create or replace function canonico.cerrar_version(
  p_tabla text, p_id uuid
) returns void
language plpgsql
security definer
set search_path = canonico, public
as $$
declare
  v_proyecto_id     uuid;
  v_organizacion_id uuid;
begin
  -- Lista blanca: acota el identificador dinámico a tablas bitemporales.
  if p_tabla not in ('gastos','presupuesto','plan_pagos','supuestos_proyecto') then
    raise exception 'Tabla % no es bitemporal', p_tabla;
  end if;

  execute format(
    'select proyecto_id, organizacion_id from canonico.%I where id = $1', p_tabla
  ) into v_proyecto_id, v_organizacion_id using p_id;

  -- Mismo mensaje para "no existe" y "no autorizado": no se confirma la
  -- existencia de un registro ajeno.
  if v_organizacion_id is null or v_organizacion_id <> canonico.org_actual() then
    raise exception 'No autorizado';
  end if;

  if canonico.rol_actual() not in ('owner','admin')
     and not exists (
       select 1 from canonico.proyecto_acceso pa
       where pa.proyecto_id = v_proyecto_id
         and pa.usuario_id  = auth.uid()
         and pa.rol = 'editor'
     )
  then
    raise exception 'No autorizado';
  end if;

  execute format(
    'update canonico.%I set conocido_hasta = now(), cerrado_por = auth.uid()
     where id = $1 and conocido_hasta is null',
    p_tabla
  ) using p_id;
end;
$$;

-- Postgres otorga EXECUTE a PUBLIC por defecto. En una función SECURITY
-- DEFINER eso es inaceptable.
revoke execute on function canonico.cerrar_version(text, uuid) from public;

comment on function canonico.cerrar_version is
  'Cierra la versión actual de un hecho. Verifica tenant y rol en el cuerpo: al ser SECURITY DEFINER, RLS no la protege.';
