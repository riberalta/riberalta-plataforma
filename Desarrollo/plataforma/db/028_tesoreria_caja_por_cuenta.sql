-- =============================================================================
-- 028 · Tesorería básica: v_caja_por_cuenta
-- =============================================================================
-- Sale del task 025 (carta de alcances §03.5). El catálogo de cuentas existe
-- desde la 003 y cada gasto/pago ya guarda su `cuenta_id` — lo que faltaba
-- era sumar: cuánto entró, cuánto salió y qué saldo queda, por cuenta.
--
-- Es una vista, no una tabla — regla 2 del proyecto ("ninguna métrica se
-- almacena"). `security_invoker = true`, mismo trato que las once vistas de
-- la 009.
--
-- 🚨 No incluye movimientos de capital (aportaciones/distribuciones,
-- `canonico.movimientos_capital`) — decisión explícita, no un olvido. El
-- saldo de caja por cuenta bancaria y el saldo de capital por socio son
-- preguntas distintas; mezclarlas en una sola cifra confunde más de lo que
-- aclara. Task 025 §3, pregunta abierta 1 — si Alex decide lo contrario,
-- esta vista se reescribe, no se parchea con un caso especial.
--
-- Solo la versión vigente de cada gasto (bitemporal: `vigente_hasta is null
-- and conocido_hasta is null`), mismo criterio que `v_egresos_por_partida`
-- (009). `pagos_recibidos` no es bitemporal — un pago cancelado se excluye
-- por `cancelado = false`, no se reproyecta.
--
-- Una cuenta sin un solo movimiento (en ningún proyecto) no produce fila —
-- null es "sin dato", no cero fabricado, mismo criterio que el resto de las
-- vistas de este proyecto. Una cuenta CON movimiento en un lado (solo
-- ingresos, o solo egresos) sí produce fila, con el lado sin dato en 0 —
-- ahí sí es un cero real: hay actividad en la cuenta, solo no de ese tipo.
-- =============================================================================

begin;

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
