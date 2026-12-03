-- =============================================================================
-- 020 · `v_cobranza_mensual` sin fan-out, y con el mes de cada cosa
-- =============================================================================
-- Corrige un defecto que encontró el code review del task 006 y que **hoy está
-- dormido**: `canonico.plan_pagos` está vacío en producción, así que ninguna de
-- las cifras que la pantalla muestra hoy cambia con esta migración. Se aplica
-- ahora justamente por eso — el día que la contadora suba el plan de pagos, que
-- es lo que la página promete manejar sola, el defecto despierta.
--
-- -----------------------------------------------------------------------------
-- 🚨 El defecto: `sum(pl.monto)` del lado "uno" de un join 1-a-N
-- -----------------------------------------------------------------------------
-- La 019 unía `plan_pagos` con `pagos_recibidos` por `pr.plan_pago_id = pl.id` y
-- agregaba las dos cosas sobre esa unión. **Nada impide que dos pagos abonen la
-- misma cuota** —no hay unique sobre `plan_pago_id`, verificado contra
-- producción— y ese es el caso normal, no el raro: un pago parcial.
--
-- Con una cuota de $10,000 pagada en dos abonos de $6,000 y $4,000, el join
-- produce dos renglones y cada uno arrastra `pl.monto = 10000`:
--
--   programado = 20,000   (debería ser 10,000)
--   recibido   = 10,000   (correcto)
--   diferencia = −10,000  (la pantalla diría que falta la mitad de una cuota
--                          que ya está saldada)
--
-- Y es exactamente la cifra que la página de cobranza existe para vigilar.
--
-- La 019 heredó esta estructura de `v_cobranza` (migración 009), **que tiene el
-- mismo defecto** y que esta migración NO toca: `v_cobranza` cuelga de otras
-- pantallas y arreglarla es un cambio con su propio alcance. Queda anotado en el
-- task 006 y en `NUMERACION.md`.
--
-- -----------------------------------------------------------------------------
-- El arreglo: agregar cada lado por separado y unir por mes
-- -----------------------------------------------------------------------------
-- Se agrega `plan_pagos` por su mes programado y `pagos_recibidos` por su mes
-- recibido, y luego se unen **a nivel mes**. Sin join fila-a-fila no hay
-- duplicación posible, y de paso se resuelve una segunda cosa que el review
-- marcó y que la 019 no había decidido explícitamente:
--
-- **Cada monto cuenta en el mes que le corresponde.** Antes, un pago casado con
-- un plan tomaba el mes de `pl.fecha_programada`, así que una cuota programada
-- en enero y pagada en febrero aparecía como "recibido" de **enero**. En una
-- tabla que se llama "Recibido por mes" eso es decir que entró dinero un mes en
-- que no entró. Ahora `recibido` va por `fecha_recibido` y `programado` por
-- `fecha_programada`, y `diferencia` pasa a ser lo que la tabla siempre quiso
-- decir: cuánto entró contra cuánto se esperaba **ese mes**.
--
-- `create or replace view` y no `drop`+`create`: no cambia ni el nombre ni el
-- tipo de ninguna columna, solo el cuerpo. Nada cuelga de esta vista todavía,
-- pero `replace` es lo que este repo usa cuando la forma se conserva.
-- =============================================================================

begin;

create or replace view lectura.v_cobranza_mensual
with (security_invoker = true) as
with programado as (
  select
    proyecto_id,
    date_trunc('month', fecha_programada)::date as mes,
    sum(monto) as programado
  from canonico.plan_pagos
  where conocido_hasta is null and vigente_hasta is null
  group by 1, 2
),
recibido as (
  select
    proyecto_id,
    date_trunc('month', fecha_recibido)::date as mes,
    count(*)                                             as pagos,
    count(*) filter (where unidad_venta_id is null)       as pagos_sin_unidad,
    sum(monto)                                           as recibido,
    coalesce(sum(monto) filter (where unidad_venta_id is null), 0) as recibido_sin_unidad
  from canonico.pagos_recibidos
  where not cancelado
  group by 1, 2
)
select
  -- ⚠️ El pago manda sobre el plan, al revés que en la 019. Un pago pertenece a
  -- SU proyecto: si un dato inconsistente colgara un pago de un plan de otro
  -- proyecto, tomar el del plan lo mostraría en la cobranza de un proyecto
  -- ajeno. Que la fila caiga del lado del pago es lo conservador.
  coalesce(r.proyecto_id, p.proyecto_id) as proyecto_id,
  coalesce(r.mes, p.mes)                 as mes,
  -- `count(*)` dentro del CTE ya solo cuenta pagos, así que aquí un mes sin
  -- pagos —solo con plan— sale en 0 y no en null.
  coalesce(r.pagos, 0)                   as pagos,
  coalesce(r.pagos_sin_unidad, 0)        as pagos_sin_unidad,
  coalesce(p.programado, 0)              as programado,
  coalesce(r.recibido, 0)                as recibido,
  coalesce(r.recibido_sin_unidad, 0)     as recibido_sin_unidad,
  coalesce(r.recibido, 0) - coalesce(p.programado, 0) as diferencia
from recibido r
full outer join programado p
  on p.proyecto_id = r.proyecto_id and p.mes = r.mes;

comment on view lectura.v_cobranza_mensual is
  'Cobranza agrupada por mes. Cada lado se agrega por su propia fecha y se unen por mes: sin join fila-a-fila no hay fan-out cuando una cuota se paga en varios abonos. `pagos_sin_unidad` y `recibido_sin_unidad` permiten señalar el pago no aplicado sin que la aplicación reste nada.';

commit;
