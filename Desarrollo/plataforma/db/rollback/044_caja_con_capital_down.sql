-- =============================================================================
-- Rollback de 044 · v_caja_por_cuenta vuelve a la definición de la 028
-- =============================================================================
-- `create or replace view` no puede quitar la columna `capital`, así que se
-- tira la vista y se recrea tal cual la dejó la 028 (sin capital en el saldo).
-- Solo una vista, sin datos propios: revertir es seguro en cualquier momento.
-- =============================================================================

begin;

drop view if exists lectura.v_caja_por_cuenta;

create view lectura.v_caja_por_cuenta
with (security_invoker = true) as
with ingresos_por_cuenta as (
  select cuenta_id, proyecto_id, sum(monto) as ingresos
  from canonico.pagos_recibidos
  where cuenta_id is not null
    and cancelado = false
  group by cuenta_id, proyecto_id
),
egresos_por_cuenta as (
  select cuenta_id, proyecto_id, sum(monto) as egresos
  from canonico.gastos
  where cuenta_id is not null
    and vigente_hasta is null
    and conocido_hasta is null
  group by cuenta_id, proyecto_id
),
movido as (
  select
    coalesce(i.cuenta_id, e.cuenta_id)     as cuenta_id,
    coalesce(i.proyecto_id, e.proyecto_id) as proyecto_id,
    i.ingresos,
    e.egresos
  from ingresos_por_cuenta i
  full outer join egresos_por_cuenta e
    on e.cuenta_id = i.cuenta_id and e.proyecto_id = i.proyecto_id
)
select
  c.organizacion_id,
  m.proyecto_id,
  c.id                            as cuenta_id,
  c.nombre                        as cuenta,
  c.tipo,
  c.banco,
  c.moneda,
  coalesce(m.ingresos, 0)         as ingresos,
  coalesce(m.egresos, 0)          as egresos,
  coalesce(m.ingresos, 0) - coalesce(m.egresos, 0) as saldo
from movido m
join canonico.cuentas c on c.id = m.cuenta_id;

comment on view lectura.v_caja_por_cuenta is
  'Tesorería básica (task 025, carta §03.5): ingresos, egresos y saldo por cuenta y proyecto. No incluye movimientos de capital — decisión explícita, ver encabezado de la migración 028.';

commit;
