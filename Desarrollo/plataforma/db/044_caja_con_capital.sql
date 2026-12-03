-- =============================================================================
-- 044 · Tesorería: el saldo por cuenta incluye el capital
-- =============================================================================
-- Sale del task 054 §5 (13-oct-2026, decisión de Alex). La 028 dejaba fuera
-- `canonico.movimientos_capital` a propósito ("el saldo de caja y el saldo de
-- capital por socio son preguntas distintas"). Con datos reales eso deja de
-- ser cierto: en Rancho Las Águilas, RA aportó $2 M al Fideicomiso 10395 y con
-- eso se pagó la opción del terreno. El gasto resta de la cuenta, y si la
-- aportación no suma, el saldo de la pantalla queda $2 M abajo del banco
-- ($6.94 M contra $8.94 M). La pregunta de Tesorería es "¿cuánto hay en la
-- cuenta?", y para responderla el capital cuenta.
--
-- El encabezado de la 028 lo anticipaba: "si Alex decide lo contrario, esta
-- vista se reescribe, no se parchea con un caso especial". Esto es esa
-- reescritura:
--
--   capital = Σ aportacion − Σ (distribucion + retorno_capital), por cuenta
--   saldo   = ingresos − egresos + capital
--
-- - Solo movimientos con `cuenta_id`: sin cuenta no se sabe de qué banco
--   salió o entró, mismo criterio que los gastos y cobros de la 028.
-- - El signo sale del `tipo`, no del monto: los montos se guardan positivos.
--   Si algún renglón trae monto negativo (Ahuehuetes tiene uno, task 032), se
--   respeta tal cual; aquí no se corrige el dato.
-- - `capital` va como columna propia, al final, para que la pantalla pueda
--   mostrar de dónde sale el saldo. `create or replace view` exige conservar
--   las columnas existentes en su orden y solo permite agregar al final.
--
-- Efecto conocido y aceptado: Ahuehuetes (4 aportaciones y 34 retornos con
-- cuenta) cambia de saldo. Alex, 13-oct: "Ahuehuetes no importa, fue la fase
-- cero". San Jerónimo no tiene capital con cuenta y no cambia.
-- =============================================================================

begin;

create or replace view lectura.v_caja_por_cuenta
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
capital_por_cuenta as (
  select
    cuenta_id,
    proyecto_id,
    sum(case when tipo = 'aportacion' then monto else -monto end) as capital
  from canonico.movimientos_capital
  where cuenta_id is not null
  group by cuenta_id, proyecto_id
),
cuentas_con_movimiento as (
  select cuenta_id, proyecto_id from ingresos_por_cuenta
  union
  select cuenta_id, proyecto_id from egresos_por_cuenta
  union
  select cuenta_id, proyecto_id from capital_por_cuenta
)
select
  c.organizacion_id,
  m.proyecto_id,
  c.id                            as cuenta_id,
  c.nombre                        as cuenta,
  c.tipo,
  c.banco,
  c.moneda,
  coalesce(i.ingresos, 0)         as ingresos,
  coalesce(e.egresos, 0)          as egresos,
  coalesce(i.ingresos, 0) - coalesce(e.egresos, 0) + coalesce(k.capital, 0) as saldo,
  coalesce(k.capital, 0)          as capital
from cuentas_con_movimiento m
join canonico.cuentas c on c.id = m.cuenta_id
left join ingresos_por_cuenta i on i.cuenta_id = m.cuenta_id and i.proyecto_id = m.proyecto_id
left join egresos_por_cuenta  e on e.cuenta_id = m.cuenta_id and e.proyecto_id = m.proyecto_id
left join capital_por_cuenta  k on k.cuenta_id = m.cuenta_id and k.proyecto_id = m.proyecto_id;

comment on view lectura.v_caja_por_cuenta is
  'Tesorería (task 025; capital desde la 044, task 054): ingresos, egresos, capital y saldo por cuenta y proyecto. saldo = ingresos − egresos + capital; capital = aportaciones − distribuciones − retornos, solo movimientos con cuenta. El saldo es el del banco.';

commit;
