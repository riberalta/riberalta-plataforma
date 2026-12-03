-- =============================================================================
-- 007 · Capital: socios, aportaciones, distribuciones, traspasos y préstamos
-- =============================================================================
-- Por qué esto existe como bloque propio:
--
-- En el consolidado de Ahuehuetes, las aportaciones de socios ($77,795,200), los
-- retornos de capital ($48,518,692.04) y los traspasos entre cuentas propias
-- ($35,141,997.10) están capturados como si fueran partidas de gasto. Sumar la
-- columna completa da $415,532,373.30 contra un P&L de $254,076,484.16. La
-- diferencia son exactamente esos tres conceptos: $161,455,889.14.
--
-- No es un error de la contadora: para tesorería sí son salidas de dinero. Pero
-- no consumen utilidad, y mezclarlas con el gasto rompe el margen. Aquí se
-- separan sin perderlas, para que el flujo de caja siga cuadrando.
--
-- Fuera de alcance en Fase 1 (diseñado, no construido): deuda bancaria
-- (crédito puente, senior, disposiciones y servicio de deuda). Entra como
-- módulo propio sin tocar lo que está aquí.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Participación de socios en un proyecto
-- -----------------------------------------------------------------------------
create table canonico.inversionistas (
  id                    uuid primary key default gen_random_uuid(),
  organizacion_id       uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id           uuid not null references canonico.proyectos(id) on delete cascade,
  tercero_id            uuid not null references canonico.terceros(id) on delete restrict,
  capital_comprometido  numeric(18,2) not null default 0,
  participacion_pct     numeric(9,6),
  hurdle_anual_pct      numeric(9,6),
  fecha_compromiso      date,
  nota                  text,
  creado_en             timestamptz not null default now(),
  actualizado_en        timestamptz not null default now(),
  unique (proyecto_id, tercero_id)
);

comment on table canonico.inversionistas is
  'El cap table. MOIC, TIR, hurdle acumulado y faltante por distribuir son vistas, nunca columnas.';

-- -----------------------------------------------------------------------------
-- Movimientos de capital
-- -----------------------------------------------------------------------------
create type canonico.tipo_movimiento_capital as enum (
  'aportacion',        -- el socio mete dinero
  'distribucion',      -- reparto de utilidad
  'retorno_capital'    -- devolución del principal
);

create table canonico.movimientos_capital (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid not null references canonico.proyectos(id) on delete cascade,
  tercero_id       uuid references canonico.terceros(id) on delete set null,
  tipo             canonico.tipo_movimiento_capital not null,
  monto            numeric(18,2) not null,
  fecha            date not null,
  llamada_capital  text,             -- 'Capital Call 1', 'Capital Call 2'
  cuenta_id        uuid references canonico.cuentas(id) on delete set null,
  concepto         text,
  nota             text,
  origen           text not null default 'manual'
                     check (origen in ('excel','pdf','manual','reconstruido','api')),
  documento_id     uuid references ingesta.documentos(id) on delete set null,
  fuente_ref       jsonb,
  perfil_id        uuid references ingesta.perfiles_mapeo(id) on delete set null,
  business_key     text not null,
  creado_en        timestamptz not null default now(),
  unique (proyecto_id, business_key)
);

create index on canonico.movimientos_capital (proyecto_id, tipo, fecha);
create index on canonico.movimientos_capital (tercero_id);

comment on table canonico.movimientos_capital is
  'Afecta caja, no resultado. Se excluye del margen y se incluye en el flujo.';

-- -----------------------------------------------------------------------------
-- Traspasos entre cuentas propias
-- -----------------------------------------------------------------------------
-- Mover dinero de la cuenta de Santander al fideicomiso no es ni gasto ni
-- ingreso: es la misma bolsa. En el consolidado aparece solo el lado de salida,
-- por eso cuenta_destino_id es opcional: se registra lo que hay sin inventar
-- la contrapartida.
-- -----------------------------------------------------------------------------
create table canonico.traspasos_internos (
  id                  uuid primary key default gen_random_uuid(),
  organizacion_id     uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id         uuid not null references canonico.proyectos(id) on delete cascade,
  cuenta_origen_id    uuid references canonico.cuentas(id) on delete set null,
  cuenta_destino_id   uuid references canonico.cuentas(id) on delete set null,
  monto               numeric(18,2) not null,
  fecha               date not null,
  concepto            text,
  beneficiario_id     uuid references canonico.terceros(id) on delete set null,
  nota                text,
  origen              text not null default 'manual'
                        check (origen in ('excel','pdf','manual','reconstruido','api')),
  documento_id        uuid references ingesta.documentos(id) on delete set null,
  fuente_ref          jsonb,
  perfil_id           uuid references ingesta.perfiles_mapeo(id) on delete set null,
  business_key        text not null,
  creado_en           timestamptz not null default now(),
  unique (proyecto_id, business_key)
);

comment on column canonico.traspasos_internos.cuenta_destino_id is
  'Opcional: el consolidado registra solo el lado de salida. No se inventa la contrapartida.';

-- -----------------------------------------------------------------------------
-- Préstamos
-- -----------------------------------------------------------------------------
-- El caso concreto: un socio salió antes de tiempo (proyecto con TIR ~20%, salió
-- al 12%) y el proyecto levantó deuda para pagarle. Esos $8.9M entraron
-- capturados como ingreso sin unidad asignada ("General"/"Averiguar"). No son
-- venta. Modelarlos aparte es lo que cierra la reconciliación de ingresos.
--
-- Es un módulo mínimo, no el motor de deuda: registra el hecho para que no
-- contamine el resultado. El servicio de deuda completo es fase posterior.
-- -----------------------------------------------------------------------------
create type canonico.tipo_prestamo as enum (
  'socio', 'bancario', 'puente', 'privado', 'otro'
);

create table canonico.prestamos (
  id                uuid primary key default gen_random_uuid(),
  organizacion_id   uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id       uuid not null references canonico.proyectos(id) on delete cascade,
  acreedor_id       uuid references canonico.terceros(id) on delete set null,
  tipo              canonico.tipo_prestamo not null default 'otro',
  monto_principal   numeric(18,2),
  tasa_anual_pct    numeric(9,6),
  fecha_inicio      date,
  fecha_vencimiento date,
  nota              text,
  creado_en         timestamptz not null default now()
);

create type canonico.tipo_movimiento_prestamo as enum (
  'disposicion',   -- entra dinero
  'amortizacion',  -- se paga principal
  'interes'        -- se paga interés
);

create table canonico.prestamo_movimientos (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid not null references canonico.proyectos(id) on delete cascade,
  prestamo_id      uuid references canonico.prestamos(id) on delete cascade,
  tipo             canonico.tipo_movimiento_prestamo not null,
  monto            numeric(18,2) not null,
  fecha            date not null,
  cuenta_id        uuid references canonico.cuentas(id) on delete set null,
  concepto         text,
  origen           text not null default 'manual'
                     check (origen in ('excel','pdf','manual','reconstruido','api')),
  documento_id     uuid references ingesta.documentos(id) on delete set null,
  fuente_ref       jsonb,
  perfil_id        uuid references ingesta.perfiles_mapeo(id) on delete set null,
  business_key     text not null,
  nota             text,
  creado_en        timestamptz not null default now(),
  unique (proyecto_id, business_key)
);

create index on canonico.prestamo_movimientos (proyecto_id, fecha);

create trigger t_inversionistas_actualizado
  before update on canonico.inversionistas
  for each row execute function canonico.tocar_actualizado_en();
