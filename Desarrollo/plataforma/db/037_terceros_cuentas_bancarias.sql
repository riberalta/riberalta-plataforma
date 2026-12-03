-- =============================================================================
-- 037 · Datos bancarios de proveedores — canonico.terceros_cuentas_bancarias
-- =============================================================================
-- Sale del task 039, Fase 4 (decidido con Alex el 10-sep-2026). Una tabla
-- nueva y nada más: no toca `canonico.terceros` ni ninguna tabla de dinero.
--
-- -----------------------------------------------------------------------------
-- Por qué tabla aparte y no columnas en `terceros`
-- -----------------------------------------------------------------------------
-- Un proveedor puede cobrar a más de una cuenta: cambia de banco a mitad de
-- proyecto, o factura distinto desde una cuenta para obra y otra para
-- honorarios. Columnas sueltas en `terceros` (`banco`, `clabe`) solo admiten
-- una — el mismo argumento que ya usa `canonico.cuenta_alias` para las cuentas
-- propias de la organización (003_catalogos.sql): varias formas de referirse
-- a la misma cosa, en tabla propia, no en columnas de la tabla principal.
--
-- -----------------------------------------------------------------------------
-- Por qué el candado de lectura es más estrecho que el de `terceros`
-- -----------------------------------------------------------------------------
-- `terceros_lectura` (008_rls.sql) abre nombre/RFC/correo/teléfono a
-- cualquier `es_personal_interno()` — todo el personal del tenant, sin
-- distinguir rol. Una CLABE es un dato más sensible que un teléfono: con ella
-- se hace una transferencia. Este task va por el mismo candado que ya usa
-- `asistente_instrucciones` (036) para lo que un `owner`/`admin` administra:
-- ni `editor` (captura pagos, no necesita ver la cuenta destino para hacerlo)
-- ni `viewer` la alcanzan. Si en el futuro `editor` sí necesita verla para
-- capturar una transferencia, se amplía explícito — no se abre por omisión.
-- =============================================================================

begin;

create table canonico.terceros_cuentas_bancarias (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  tercero_id       uuid not null references canonico.terceros(id) on delete cascade,
  banco            text not null,
  titular          text,               -- si la cuenta no está a nombre exacto de terceros.nombre
  clabe            text,
  numero_cuenta    text,
  alias            text,               -- "cuenta de obra", "la que usa para honorarios" — para distinguir cuando hay más de una
  activa           boolean not null default true,
  nota             text,
  creado_por       uuid references canonico.usuarios(id) on delete set null,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now()
);

create index on canonico.terceros_cuentas_bancarias (organizacion_id, tercero_id);

comment on table canonico.terceros_cuentas_bancarias is
  'Cuentas bancarias de un proveedor/tercero — puede tener varias. Lectura y escritura restringidas a owner/admin (008_rls.sql/036 usan el mismo candado para catálogos sensibles); ni editor ni viewer la alcanzan.';
comment on column canonico.terceros_cuentas_bancarias.creado_por is
  'Quién la capturó. Mismo argumento que contratos_obra.creado_por (024): se teclea a mano, sin autor es una afirmación sin firma.';

create trigger t_terceros_cuentas_bancarias_actualizado
  before update on canonico.terceros_cuentas_bancarias
  for each row execute function canonico.tocar_actualizado_en();

-- -----------------------------------------------------------------------------
-- RLS — mismo argumento que 024/035/036: la 018 (retiro de las 114 políticas)
-- sigue escrita y sin aplicar, así que una tabla nueva sin política queda
-- incoherente con el resto de `canonico` y de plano ilegible para
-- `authenticated`, que es a quien gobiernan estas políticas.
-- -----------------------------------------------------------------------------
alter table canonico.terceros_cuentas_bancarias enable row level security;
alter table canonico.terceros_cuentas_bancarias force row level security;

create policy terceros_cuentas_bancarias_lectura on canonico.terceros_cuentas_bancarias
  for select using (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner', 'admin')
  );

create policy terceros_cuentas_bancarias_escritura on canonico.terceros_cuentas_bancarias
  for all using (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner', 'admin')
  );

grant select, insert, update, delete on canonico.terceros_cuentas_bancarias to authenticated;
grant all                            on canonico.terceros_cuentas_bancarias to service_role;

commit;
