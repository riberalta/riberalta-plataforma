-- =============================================================================
-- Rollback de 050 · estatus `aportada` y pagos en especie / permuta
-- =============================================================================
-- Deja las vistas y el `check` exactamente como estaban antes de la 050 (cada
-- cuerpo es la última definición previa: 009 v_valor_proyecto / v_cobranza /
-- v_flujo_mensual, 013 v_inventario, 015 v_unidades, 020 v_cobranza_mensual,
-- 044 v_caja_por_cuenta, 045 v_cobranza_unidad, 041 v_resumen_proyecto).
--
-- NO pierde datos: si existe alguna unidad `aportada` o algún pago con
-- forma_pago 'especie' / 'permuta', FALLA con un mensaje antes de tocar nada.
-- Hay que reclasificarlas primero (o exportarlas), decisión de una persona.
--
-- ⚠️ Lo que Postgres no permite: quitar un valor de un enum. La etiqueta
-- `aportada` se queda en `canonico.estatus_venta` y `saldo_inicial` en
-- `canonico.concepto_cobro` (sin filas ni referencias, son inertes). Reaplicar la 050 es idempotente. Rehacer el tipo exige tirar todas
-- las vistas que dependen de `unidades_venta.estatus`; no vale el riesgo.
--
-- `v_inventario` pierde la columna `aportadas`, y `create or replace` no puede
-- quitar columnas: se tira y se recrea, y con ella `v_resumen_proyecto` (la
-- única que depende de ella; cuerpo de la 041). Los privilegios se otorgan de
-- nuevo.
-- =============================================================================

begin;

do $$
declare
  v_aportadas int;
  v_especie   int;
  v_saldos    int;
  v_pagos_saldo int;
begin
  select count(*) into v_aportadas
  from canonico.unidades_venta where estatus::text = 'aportada';
  select count(*) into v_especie
  from canonico.pagos_recibidos where forma_pago in ('especie', 'permuta');
  select count(*) into v_saldos
  from canonico.plan_pagos where concepto::text = 'saldo_inicial';
  select count(*) into v_pagos_saldo
  from canonico.pagos_recibidos where concepto::text = 'saldo_inicial';

  if v_aportadas > 0 or v_especie > 0 or v_saldos > 0 or v_pagos_saldo > 0 then
    raise exception
      'No se puede revertir la 050: hay % unidad(es) con estatus aportada, % pago(s) con forma_pago especie/permuta y % renglón(es) de plan y % pago(s) recibido(s) con concepto saldo_inicial. Reclasifícalos o expórtalos primero; este rollback no borra ni reescribe datos.',
      v_aportadas, v_especie, v_saldos, v_pagos_saldo;
  end if;
end
$$;

-- Vistas que dependen de v_inventario, antes de recrearla.
drop view if exists lectura.v_resumen_proyecto;
drop view if exists lectura.v_inventario;

-- -----------------------------------------------------------------------------
-- check de forma_pago de la 006
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'canonico.pagos_recibidos'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%forma_pago%'
  loop
    execute format('alter table canonico.pagos_recibidos drop constraint %I', r.conname);
  end loop;
end
$$;

alter table canonico.pagos_recibidos
  add constraint pagos_recibidos_forma_pago_check
  check (forma_pago in ('efectivo','transferencia','cheque','tarjeta','otro'));

comment on column canonico.pagos_recibidos.forma_pago is null;

-- -----------------------------------------------------------------------------
-- v_unidades (015)
-- -----------------------------------------------------------------------------
create or replace view lectura.v_unidades
with (security_invoker = true) as
select
  uv.id                as unidad_venta_id,
  uv.proyecto_id,
  uv.etiqueta,
  uv.estatus,
  uv.canal,
  uv.fecha_venta,
  t.nombre             as cliente,
  uv.precio_lista,
  m.m2_total,
  case when coalesce(m.m2_total, 0) > 0
       then round(uv.precio_lista / m.m2_total, 2)
  end                  as precio_m2,
  m.unidades_fisicas,
  coalesce(c.cobrado, 0)                        as cobrado,
  uv.precio_lista - coalesce(c.cobrado, 0)      as por_cobrar,
  -- Agregada por la 015. Va al final porque `create or replace` no admite otra
  -- posición, no porque importe menos que `fecha_venta`: son dos fechas
  -- independientes y las dos se muestran y se capturan.
  uv.fecha_escritura
from canonico.unidades_venta uv
left join canonico.terceros t on t.id = uv.cliente_id
left join lateral (
  select sum(coalesce(u.m2_interior, 0) + coalesce(u.m2_exterior, 0)) as m2_total,
         count(*)                                                     as unidades_fisicas
  from canonico.unidad_venta_componente uvc
  join canonico.unidades u on u.id = uvc.unidad_id
  where uvc.unidad_venta_id = uv.id
) m on true
left join lateral (
  select sum(pr.monto) as cobrado
  from canonico.pagos_recibidos pr
  where pr.unidad_venta_id = uv.id and not pr.cancelado
) c on true;

comment on view lectura.v_unidades is
  'unidades_fisicas > 1 marca las unidades fusionadas (PB-03 y PB-04, PH-03 y PH-04). Las dos fechas son capturables desde el detalle de unidad: hoy están en null en las 30.';

-- -----------------------------------------------------------------------------
-- v_inventario (013), recreada
-- -----------------------------------------------------------------------------
create view lectura.v_inventario
with (security_invoker = true) as
select
  proyecto_id,
  count(*)                                                       as unidades_venta,
  sum(unidades_fisicas)                                          as unidades_fisicas,
  count(*) filter (where estatus = 'disponible')                 as disponibles,
  count(*) filter (where estatus = 'apartada')                   as apartadas,
  count(*) filter (where estatus in ('vendida','escriturada','finiquitada')) as vendidas,
  round(
    100.0 * count(*) filter (where estatus in ('vendida','escriturada','finiquitada'))
    / nullif(count(*), 0), 2
  )                                                              as pct_vendido,
  sum(m2_total)                                                  as m2_totales,
  -- `nullif` en el divisor: sin m² capturados el resultado es null —"no
  -- disponible"— y no un cero que se leería como "el metro cuadrado vale cero".
  round(sum(precio_lista) / nullif(sum(m2_total), 0), 2)         as precio_m2_ponderado
from lectura.v_unidades
group by proyecto_id;

grant select on lectura.v_inventario to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- v_resumen_proyecto (041), recreada
-- -----------------------------------------------------------------------------
create view lectura.v_resumen_proyecto
with (security_invoker = true) as
with unidades_agg as (
  select
    proyecto_id,
    sum(precio_lista) filter (
      where estatus in ('vendida', 'escriturada', 'finiquitada')
    ) as ingreso_firme,
    sum(precio_lista) filter (where estatus = 'apartada')   as ingreso_apartado,
    sum(precio_lista) filter (where estatus = 'disponible') as ingreso_disponible
  from lectura.v_unidades
  group by proyecto_id
),
-- `v_real_vs_presupuesto` no expone `naturaleza` (solo partida_id/nombre), así
-- que se resuelve aquí contra el catálogo. Su `presupuestado`/`erogado` YA
-- vienen enmascarados por `puede_ver_costos()` desde la 009 — sumarlos aquí no
-- reabre nada, solo hereda la máscara.
costo_agg as (
  select
    rp.proyecto_id,
    sum(rp.presupuestado)                                          as presupuestado_total,
    sum(rp.erogado) filter (where p.naturaleza = 'costo_duro')     as erogado_obra,
    sum(rp.presupuestado) filter (where p.naturaleza = 'costo_duro') as presupuestado_obra,
    bool_or(coalesce(rp.presupuestado, 0) > 0)                     as hay_baseline
  from lectura.v_real_vs_presupuesto rp
  join canonico.partidas p on p.id = rp.partida_id
  group by rp.proyecto_id
),
capital_agg as (
  select
    proyecto_id,
    sum(capital_comprometido) as capital_comprometido,
    sum(aportado)             as capital_aportado
  from lectura.v_capital
  group by proyecto_id
)
select
  v.proyecto_id,
  -- Los tres se coalescen a 0: son `sum(precio_lista) filter (...)` sobre un
  -- estatus que puede tener cero unidades (0 apartadas hoy en San Jerónimo,
  -- 0 disponibles también) y eso es un CERO REAL —el valor de ese balde está
  -- vacío—, no ausencia de dato. Distinto del resto de la vista, donde null
  -- significa "no se puede calcular" (sin proforma, sin capital, sin costos).
  coalesce(ua.ingreso_firme, 0)                                         as ingreso_firme,
  coalesce(ua.ingreso_apartado, 0)                                      as ingreso_apartado,
  coalesce(ua.ingreso_disponible, 0)                                    as ingreso_disponible,
  pp.ingresos_totales                                                   as meta_ventas,
  case when pp.ingresos_totales is not null then
    greatest(0, pp.ingresos_totales
                - coalesce(ua.ingreso_firme, 0)
                - coalesce(ua.ingreso_apartado, 0))
  end                                                                  as faltante_para_meta,
  case when pp.ingresos_totales is not null then
    v.valor_total - pp.ingresos_totales
  end                                                                  as inventario_vs_meta,
  case when coalesce(pp.ingresos_totales, 0) <> 0 then
    round(100.0 * coalesce(ua.ingreso_firme, 0) / pp.ingresos_totales, 2)
  end                                                                  as pct_firme_sobre_meta,
  case when coalesce(v.vendido, 0) <> 0 then
    round(100.0 * coalesce(v.cobrado, 0) / v.vendido, 2)
  end                                                                  as pct_cobrado,
  case when canonico.puede_ver_costos(v.proyecto_id) then
    case when coalesce(ca.presupuestado_total, 0) > 0
         then ca.presupuestado_total
         else pyl.egresos_totales
    end
  end                                                                  as costo_total,
  coalesce(ca.hay_baseline, false)                                     as hay_baseline,
  case when coalesce(iv.unidades_venta, 0) > 0
       then round(v.valor_total / iv.unidades_venta, 2)
  end                                                                  as precio_promedio_unidad,
  case when canonico.puede_ver_costos(v.proyecto_id)
        and coalesce(iv.unidades_venta, 0) > 0
        and v.valor_total > 0 then
    ceil(
      (case when coalesce(ca.presupuestado_total, 0) > 0
            then ca.presupuestado_total
            else pyl.egresos_totales end)
      / (v.valor_total / iv.unidades_venta)
    )::int
  end                                                                  as unidades_break_even,
  case when canonico.puede_ver_costos(v.proyecto_id)
        and coalesce(iv.unidades_venta, 0) > 0
        and v.valor_total > 0 then
    greatest(0,
      ceil(
        (case when coalesce(ca.presupuestado_total, 0) > 0
              then ca.presupuestado_total
              else pyl.egresos_totales end)
        / (v.valor_total / iv.unidades_venta)
      )::int
      - coalesce(iv.vendidas, 0)
    )
  end                                                                  as faltan_para_break_even,
  case when canonico.puede_ver_costos(v.proyecto_id) then ca.erogado_obra end as erogado_obra,
  -- 041: con presupuesto, utilidad proyectada ÷ presupuesto de obra; sin él,
  -- el cálculo de la 034 (utilidad a la fecha ÷ obra erogada).
  case when canonico.puede_ver_costos(v.proyecto_id) then
    case when coalesce(ca.presupuestado_total, 0) > 0 then
      case when coalesce(ca.presupuestado_obra, 0) <> 0 then
        round(100.0 * (v.valor_total - ca.presupuestado_total) / ca.presupuestado_obra, 2)
      end
    when coalesce(ca.erogado_obra, 0) <> 0 then
      round(100.0 * pyl.utilidad_neta / ca.erogado_obra, 2)
    end
  end                                                                  as margen_sobre_obra_pct,
  case when pico.mes is not null then abs(least(0, pico.acumulado_operativo)) end as capital_requerido,
  pico.mes                                                              as mes_pico,
  cap.capital_aportado,
  cap.capital_comprometido,
  -- 041: utilidad proyectada = valor del inventario − presupuesto total, solo
  -- con baseline. Sin baseline es la utilidad a la fecha de v_pyl (lo único
  -- que hay); `hay_baseline` le dice a la pantalla cuál de las dos es.
  case when canonico.puede_ver_costos(v.proyecto_id) then
    case when coalesce(ca.presupuestado_total, 0) > 0
         then v.valor_total - ca.presupuestado_total
         else pyl.utilidad_neta
    end
  end                                                                  as utilidad_proyectada,
  case when canonico.puede_ver_costos(v.proyecto_id) and v.valor_total <> 0 then
    case when coalesce(ca.presupuestado_total, 0) > 0
         then round(100.0 * (v.valor_total - ca.presupuestado_total) / v.valor_total, 4)
         else pyl.margen_pct
    end
  end                                                                  as margen_proyectado_pct,
  case when canonico.puede_ver_costos(v.proyecto_id) then ca.presupuestado_obra end as presupuestado_obra
from lectura.v_valor_proyecto v
join lectura.v_pyl pyl               on pyl.proyecto_id = v.proyecto_id
left join lectura.v_inventario iv    on iv.proyecto_id = v.proyecto_id
left join unidades_agg ua            on ua.proyecto_id = v.proyecto_id
left join canonico.proforma_parametrico pp on pp.proyecto_id = v.proyecto_id
left join costo_agg ca               on ca.proyecto_id = v.proyecto_id
left join capital_agg cap            on cap.proyecto_id = v.proyecto_id
left join lateral (
  select fm.mes, fm.acumulado_operativo
  from lectura.v_flujo_mensual_acumulado fm
  where fm.proyecto_id = v.proyecto_id
  order by fm.acumulado_operativo asc, fm.mes asc
  limit 1
) pico on true;

comment on view lectura.v_resumen_proyecto is
  '041: utilidad_proyectada/margen_proyectado_pct (valor − presupuesto con baseline) y margen_sobre_obra_pct contra presupuesto de obra. Los ocho KPIs y los datos de meta de ventas / punto de equilibrio del resumen estilo Águilas (task 033). costo_total, unidades_break_even, faltan_para_break_even y margen_sobre_obra_pct pasan por canonico.puede_ver_costos(); capital_requerido no, porque es efectivo (v_flujo_mensual_acumulado.acumulado_operativo), no costo.';

grant select on lectura.v_resumen_proyecto to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- v_valor_proyecto (009)
-- -----------------------------------------------------------------------------
create or replace view lectura.v_valor_proyecto
with (security_invoker = true) as
select
  proyecto_id,
  sum(precio_lista)                                                        as valor_total,
  sum(precio_lista) filter (where estatus <> 'disponible')                 as vendido,
  sum(precio_lista) filter (where estatus =  'disponible')                 as por_vender,
  sum(cobrado)                                                             as cobrado,
  sum(precio_lista) filter (where estatus <> 'disponible') - sum(cobrado)  as por_cobrar
from lectura.v_unidades
group by proyecto_id;

comment on view lectura.v_valor_proyecto is
  'Reproduce el bloque INGRESOS del P&L del cliente. El cobrado sale de pagos_recibidos aplicados, no de una columna capturada.';

-- -----------------------------------------------------------------------------
-- v_cobranza (009)
-- -----------------------------------------------------------------------------
create or replace view lectura.v_cobranza
with (security_invoker = true) as
select
  coalesce(pl.proyecto_id, pr.proyecto_id)         as proyecto_id,
  coalesce(pl.unidad_venta_id, pr.unidad_venta_id) as unidad_venta_id,
  date_trunc('month', coalesce(pl.fecha_programada, pr.fecha_recibido))::date as mes,
  coalesce(sum(pl.monto), 0)                       as programado,
  coalesce(sum(pr.monto), 0)                       as recibido,
  coalesce(sum(pr.monto), 0) - coalesce(sum(pl.monto), 0) as diferencia
from (
  select * from canonico.plan_pagos
  where conocido_hasta is null and vigente_hasta is null
) pl
full outer join (
  select * from canonico.pagos_recibidos where not cancelado
) pr on pr.plan_pago_id = pl.id
group by 1, 2, 3;

-- -----------------------------------------------------------------------------
-- v_flujo_mensual (009)
-- -----------------------------------------------------------------------------
create or replace view lectura.v_flujo_mensual
with (security_invoker = true) as
with mov as (
  select proyecto_id, date_trunc('month', fecha_recibido)::date as mes,
         'cobranza'::text as concepto, monto
  from canonico.pagos_recibidos where not cancelado
  union all
  select proyecto_id, date_trunc('month', fecha)::date, 'egreso_operativo', -monto
  from canonico.gastos where conocido_hasta is null and vigente_hasta is null
  union all
  select proyecto_id, date_trunc('month', fecha)::date,
         case tipo when 'aportacion' then 'aportacion_capital' else 'retorno_capital' end,
         case tipo when 'aportacion' then monto else -monto end
  from canonico.movimientos_capital
  union all
  select proyecto_id, date_trunc('month', fecha)::date, 'traspaso_interno', -monto
  from canonico.traspasos_internos
  union all
  select proyecto_id, date_trunc('month', fecha)::date,
         case tipo when 'disposicion' then 'prestamo_disposicion' else 'prestamo_pago' end,
         case tipo when 'disposicion' then monto else -monto end
  from canonico.prestamo_movimientos
)
select proyecto_id, mes, concepto, sum(monto) as monto
from mov
group by 1, 2, 3;

-- -----------------------------------------------------------------------------
-- v_cobranza_mensual (020)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- v_caja_por_cuenta (044)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- v_cobranza_unidad (045): pierde la columna cobrado_especie, así que se tira y se
-- recrea (no tiene vistas dependientes).
-- -----------------------------------------------------------------------------
drop view if exists lectura.v_cobranza_unidad;

create view lectura.v_cobranza_unidad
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

grant select on lectura.v_cobranza_unidad to authenticated, service_role;

grant select on lectura.v_unidades         to authenticated, service_role;
grant select on lectura.v_valor_proyecto   to authenticated, service_role;
grant select on lectura.v_cobranza         to authenticated, service_role;
grant select on lectura.v_flujo_mensual    to authenticated, service_role;
grant select on lectura.v_cobranza_mensual to authenticated, service_role;
grant select on lectura.v_caja_por_cuenta  to authenticated, service_role;

commit;
