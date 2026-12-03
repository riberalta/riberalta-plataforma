-- =============================================================================
-- 045 · Contrato vs pagado: "debía a hoy" por unidad y estado de cuenta FIFO
-- =============================================================================
-- Sale del task 057 (13-oct-2026), pedido de Alberto (ABH Riberalta) con la
-- captura de su tablero: por unidad, cuánto DEBÍA haber pagado el comprador a
-- la fecha según el calendario pactado, cuánto pagó, y la diferencia (atraso
-- en rojo, adelanto en verde). Y por unidad, el estado de cuenta: cada renglón
-- pactado con lo que ya lo cubre.
--
-- Dos vistas, cero tablas nuevas, cero datos propios.
--
-- 1. `lectura.v_cobranza_unidad` gana cuatro columnas AL FINAL (`create or
--    replace view` no admite otra posición):
--
--      pactado_total   Σ plan_pagos vigente de la unidad. NULL sin plan.
--      debia_a_hoy     Σ plan_pagos vigente con fecha_programada <= current_date.
--                      NULL sin plan (no cero: "no se sabe" ≠ "no debía nada").
--                      Con plan pero nada vencido todavía → 0.
--      diferencia      cobrado − debia_a_hoy. Negativo = atraso, positivo =
--                      adelanto. NULL sin plan.
--      tiene_contrato  hay un PDF en el expediente de la unidad con categoría
--                      `documento` (task 058 fase 1, antes 056, subió los 7 de Águilas).
--
--    "Hoy" es `current_date` del servidor de Postgres (regla 2 del producto:
--    la fecha de corte no la decide el navegador). El plan vigente es el
--    bitemporal de siempre: `conocido_hasta is null and vigente_hasta is null`.
--
-- 2. `lectura.v_estado_cuenta_unidad`: un renglón por pago pactado vigente,
--    con `cubierto` / `pendiente` / `estado` calculados aplicando lo cobrado
--    de la unidad **en orden de fecha, como bolsa (FIFO)** — el mismo criterio
--    de `conciliarUnidad()` del tablero de Alberto, que él ya validó contra
--    sus números. No se liga pago con renglón (`pagos_recibidos.plan_pago_id`
--    casi siempre es null): se aplican acumulados.
--
--      acumulado_antes = Σ monto de los renglones anteriores (ventana)
--      cubierto        = greatest(0, least(monto, cobrado − acumulado_antes))
--      pendiente       = monto − cubierto
--      estado          = 'cubierto' | 'parcial' | 'pendiente'
--      vencido         = fecha_programada <= current_date
--
--    El orden de aplicación es (fecha_programada, numero_pago, id): dos
--    renglones del mismo día se desempatan por número de pago, y si tampoco,
--    por id para que la ventana sea determinista.
--
-- Ninguna de las dos vistas inventa cifras: suman lo que ya está en
-- `plan_pagos` y `pagos_recibidos`, acotadas por el `proyecto_id` que la
-- frontera (`lib/db/alcance.ts`) filtra. `v_estado_cuenta_unidad` es superficie
-- nueva: lleva su sección en `pruebas:alcance`.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. v_cobranza_unidad + pactado_total, debia_a_hoy, diferencia, tiene_contrato
-- -----------------------------------------------------------------------------
create or replace view lectura.v_cobranza_unidad
with (security_invoker = true) as
select
  u.proyecto_id,
  u.unidad_venta_id,
  u.etiqueta,
  u.estatus,
  u.cliente,
  u.precio_lista,
  u.cobrado,
  u.por_cobrar,
  u.unidades_fisicas,
  round(100.0 * u.cobrado / nullif(u.precio_lista, 0), 2) as avance_pct,
  p.pactado_total,
  p.debia_a_hoy,
  case when p.debia_a_hoy is null then null
       else u.cobrado - p.debia_a_hoy end                   as diferencia,
  coalesce(d.tiene_contrato, false)                        as tiene_contrato
from lectura.v_unidades u
left join lateral (
  select
    sum(pl.monto)                                                     as pactado_total,
    coalesce(sum(pl.monto) filter (where pl.fecha_programada <= current_date), 0) as debia_a_hoy
  from canonico.plan_pagos pl
  where pl.unidad_venta_id = u.unidad_venta_id
    and pl.conocido_hasta is null and pl.vigente_hasta is null
  having count(*) > 0
) p on true
left join lateral (
  select true as tiene_contrato
  from ingesta.documentos d
  where d.unidad_venta_id = u.unidad_venta_id
    and d.categoria = 'documento'
  limit 1
) d on true;

comment on view lectura.v_cobranza_unidad is
  'Avance de cobro por unidad. `avance_pct` es NULL sin precio de lista —no cero— y puede pasar de 100. Desde la 045: `debia_a_hoy` (pactado vencido a current_date), `diferencia` (cobrado − debía; negativo = atraso) y `pactado_total`, los tres NULL si la unidad no tiene plan de pagos vigente; `tiene_contrato` = hay PDF categoría documento en su expediente.';

-- -----------------------------------------------------------------------------
-- 2. v_estado_cuenta_unidad: el pactado con lo cobrado aplicado FIFO
-- -----------------------------------------------------------------------------
create view lectura.v_estado_cuenta_unidad
with (security_invoker = true) as
with pactado as (
  select
    pl.proyecto_id,
    pl.unidad_venta_id,
    pl.id                                   as plan_pago_id,
    pl.numero_pago,
    pl.concepto,
    pl.monto,
    pl.fecha_programada,
    coalesce(sum(pl.monto) over (
      partition by pl.unidad_venta_id
      order by pl.fecha_programada, pl.numero_pago, pl.id
      rows between unbounded preceding and 1 preceding
    ), 0)                                   as acumulado_antes
  from canonico.plan_pagos pl
  where pl.conocido_hasta is null and pl.vigente_hasta is null
),
cobrado as (
  select pr.unidad_venta_id, sum(pr.monto) as cobrado
  from canonico.pagos_recibidos pr
  where not pr.cancelado
  group by pr.unidad_venta_id
),
aplicado as (
  select
    p.*,
    greatest(0::numeric, least(p.monto, coalesce(c.cobrado, 0) - p.acumulado_antes)) as cubierto
  from pactado p
  left join cobrado c on c.unidad_venta_id = p.unidad_venta_id
)
select
  a.proyecto_id,
  a.unidad_venta_id,
  a.plan_pago_id,
  a.numero_pago,
  a.concepto,
  a.monto,
  a.fecha_programada,
  (a.fecha_programada <= current_date)        as vencido,
  a.cubierto,
  a.monto - a.cubierto                        as pendiente,
  case
    when a.cubierto >= a.monto then 'cubierto'
    when a.cubierto > 0        then 'parcial'
    else                            'pendiente'
  end                                         as estado
from aplicado a;

comment on view lectura.v_estado_cuenta_unidad is
  'Un renglón por pago pactado vigente de la unidad, con lo cobrado aplicado en orden de fecha como bolsa (FIFO): cubierto, pendiente y estado. No liga pago con renglón; aplica acumulados. Task 057, migración 045.';

-- -----------------------------------------------------------------------------
-- 3. Privilegios (idempotentes, como en la 019)
-- -----------------------------------------------------------------------------
grant select on lectura.v_cobranza_unidad      to authenticated;
grant select on lectura.v_cobranza_unidad      to service_role;
grant select on lectura.v_estado_cuenta_unidad to authenticated;
grant select on lectura.v_estado_cuenta_unidad to service_role;

commit;
