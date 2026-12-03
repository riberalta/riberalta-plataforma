-- =============================================================================
-- 009 · Capa de lectura
-- =============================================================================
-- Ninguna métrica se almacena. El valor del proyecto, el margen, el porcentaje
-- vendido y el por cobrar se computan aquí, de los hechos. Cambiar el dashboard
-- es cambiar una vista, no migrar la base.
--
-- Todas las vistas van con security_invoker: se ejecutan con los permisos de
-- quien consulta, así que heredan RLS. Sin esto, una vista sería un túnel para
-- saltarse el aislamiento entre tenants.
--
-- Regla de vigencia: los hechos bitemporales se leen solo en su versión actual
-- (conocido_hasta is null and vigente_hasta is null). Las consultas históricas
-- "a fecha X" son funciones aparte, explícitas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Unidades: inventario con m2 agregados y cobranza aplicada
-- -----------------------------------------------------------------------------
create view lectura.v_unidades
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
  uv.precio_lista - coalesce(c.cobrado, 0)      as por_cobrar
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
  'unidades_fisicas > 1 marca las unidades fusionadas (PB-03 y PB-04, PH-03 y PH-04).';

-- -----------------------------------------------------------------------------
-- Inventario agregado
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
  sum(m2_total)                                                  as m2_totales
from lectura.v_unidades
group by proyecto_id;

-- -----------------------------------------------------------------------------
-- Valor y cobranza del proyecto
-- -----------------------------------------------------------------------------
create view lectura.v_valor_proyecto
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
-- Egresos por partida
-- -----------------------------------------------------------------------------
create view lectura.v_egresos_por_partida
with (security_invoker = true) as
select
  g.proyecto_id,
  p.id            as partida_id,
  p.codigo,
  p.nombre        as partida,
  p.naturaleza,
  count(*)        as movimientos,
  sum(g.monto)    as erogado
from canonico.gastos g
join canonico.partidas p on p.id = g.partida_id
where g.conocido_hasta is null
  and g.vigente_hasta  is null
group by g.proyecto_id, p.id, p.codigo, p.nombre, p.naturaleza;

-- -----------------------------------------------------------------------------
-- Real contra presupuesto
-- -----------------------------------------------------------------------------
create view lectura.v_real_vs_presupuesto
with (security_invoker = true) as
select
  coalesce(r.proyecto_id, b.proyecto_id)  as proyecto_id,
  coalesce(r.partida_id,  b.partida_id)   as partida_id,
  coalesce(r.partida,     p.nombre)       as partida,
  -- Mismo criterio que v_pyl: null, no cero, para quien no ve costos.
  case when canonico.puede_ver_costos(coalesce(r.proyecto_id, b.proyecto_id))
       then coalesce(b.presupuestado, 0) end as presupuestado,
  case when canonico.puede_ver_costos(coalesce(r.proyecto_id, b.proyecto_id))
       then coalesce(r.erogado, 0) end       as erogado,
  case when canonico.puede_ver_costos(coalesce(r.proyecto_id, b.proyecto_id))
       then coalesce(b.presupuestado, 0) - coalesce(r.erogado, 0) end as variacion,
  case when canonico.puede_ver_costos(coalesce(r.proyecto_id, b.proyecto_id))
        and coalesce(b.presupuestado, 0) <> 0
       then round(100.0 * coalesce(r.erogado, 0) / b.presupuestado, 2)
  end                                     as pct_ejercido
from lectura.v_egresos_por_partida r
full outer join (
  select proyecto_id, partida_id, sum(monto) as presupuestado
  from canonico.presupuesto
  where conocido_hasta is null and vigente_hasta is null
  group by proyecto_id, partida_id
) b on b.proyecto_id = r.proyecto_id and b.partida_id = r.partida_id
left join canonico.partidas p on p.id = coalesce(r.partida_id, b.partida_id);

comment on view lectura.v_real_vs_presupuesto is
  'El corazón del valor prometido. Queda vacía del lado presupuestado hasta que el cliente entregue el baseline por partida.';

-- -----------------------------------------------------------------------------
-- Estado de resultados
-- -----------------------------------------------------------------------------
-- Ocultar no es lo mismo que mentir.
--
-- A un rol sin acceso a costos, RLS le filtra todas las filas de `gastos`. El
-- LEFT JOIN no falla: simplemente no aporta nada y el coalesce deja los egresos
-- en cero. Cero egresos produce utilidad = ingresos y margen de 100%. La vista
-- sería segura y aun así estaría entregando una cifra falsa — y peor, a través
-- del asistente conversacional, que respondería "el margen es 100%".
--
-- Por eso las tres columnas derivadas de costo se anulan explícitamente cuando
-- el usuario no puede verlas. Null se lee como "no disponible"; cero no.
create view lectura.v_pyl
with (security_invoker = true) as
select
  v.proyecto_id,
  v.valor_total                              as ingresos_totales,
  v.vendido,
  v.por_vender,
  v.cobrado,
  v.por_cobrar,
  case when canonico.puede_ver_costos(v.proyecto_id)
       then coalesce(e.egresos, 0) end       as egresos_totales,
  case when canonico.puede_ver_costos(v.proyecto_id)
       then v.valor_total - coalesce(e.egresos, 0) end as utilidad_neta,
  case when canonico.puede_ver_costos(v.proyecto_id) and v.valor_total <> 0
       then round(100.0 * (v.valor_total - coalesce(e.egresos, 0)) / v.valor_total, 4)
  end                                        as margen_pct
from lectura.v_valor_proyecto v
left join (
  select proyecto_id, sum(erogado) as egresos
  from lectura.v_egresos_por_partida
  group by proyecto_id
) e on e.proyecto_id = v.proyecto_id;

comment on view lectura.v_pyl is
  'Los egresos suman solo gastos operativos. Las columnas de costo son null (no cero) para quien no puede verlas: un cero producido por RLS es una cifra falsa.';

-- -----------------------------------------------------------------------------
-- Cobranza: programado contra recibido
-- -----------------------------------------------------------------------------
create view lectura.v_cobranza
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
-- Flujo de efectivo mensual
-- -----------------------------------------------------------------------------
-- Aquí sí entran capital, traspasos y préstamos: afectan caja aunque no afecten
-- resultado. Es la diferencia entre "cuánto ganamos" y "cuánto hay en el banco".
-- -----------------------------------------------------------------------------
create view lectura.v_flujo_mensual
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
-- Capital: cap table con lo efectivamente movido
-- -----------------------------------------------------------------------------
create view lectura.v_capital
with (security_invoker = true) as
select
  i.proyecto_id,
  i.tercero_id,
  t.nombre                                     as socio,
  i.capital_comprometido,
  i.participacion_pct,
  i.hurdle_anual_pct,
  coalesce(m.aportado, 0)                      as aportado,
  coalesce(m.distribuido, 0)                   as distribuido,
  case when coalesce(m.aportado, 0) > 0
       then round(coalesce(m.distribuido, 0) / m.aportado, 4)
  end                                          as moic
from canonico.inversionistas i
join canonico.terceros t on t.id = i.tercero_id
left join lateral (
  select
    sum(mc.monto) filter (where mc.tipo = 'aportacion')                        as aportado,
    sum(mc.monto) filter (where mc.tipo in ('distribucion','retorno_capital')) as distribuido
  from canonico.movimientos_capital mc
  where mc.proyecto_id = i.proyecto_id and mc.tercero_id = i.tercero_id
) m on true;

comment on view lectura.v_capital is
  'El MOIC se calcula, no se captura. La TIR requiere el vector de flujos con fecha y es función aparte.';

-- -----------------------------------------------------------------------------
-- Licencias por vencer
-- -----------------------------------------------------------------------------
-- El cliente reportó enterarse de vencimientos una semana tarde. Esta vista es
-- la que alimenta el recordatorio.
-- -----------------------------------------------------------------------------
create view lectura.v_licencias_alerta
with (security_invoker = true) as
select
  l.proyecto_id,
  l.id as licencia_id,
  l.nombre,
  l.dependencia,
  l.estatus,
  l.fecha_vencimiento,
  (l.fecha_vencimiento - current_date)          as dias_restantes,
  l.recordatorio_dias,
  u.nombre                                      as responsable,
  case
    when l.fecha_vencimiento is null                                  then 'sin_fecha'
    when l.fecha_vencimiento <  current_date                          then 'vencida'
    when l.fecha_vencimiento <= current_date + l.recordatorio_dias    then 'por_vencer'
    else 'vigente'
  end                                           as alerta
from canonico.licencias l
left join canonico.usuarios u on u.id = l.responsable_id
where l.estatus <> 'no_aplica';

-- -----------------------------------------------------------------------------
-- Trazabilidad: de dónde salió cada cifra
-- -----------------------------------------------------------------------------
-- Lo que permite responder "¿de dónde sacaste ese número?" con la hoja y el
-- renglón exactos del archivo original. Es la respuesta al riesgo de que el
-- cliente desconfíe de una cifra migrada.
-- -----------------------------------------------------------------------------
create view lectura.v_trazabilidad_gastos
with (security_invoker = true) as
select
  g.id                        as gasto_id,
  g.proyecto_id,
  g.fecha,
  g.concepto,
  g.monto,
  p.nombre                    as partida,
  g.origen,
  d.nombre_archivo,
  g.fuente_ref ->> 'hoja'     as hoja,
  g.fuente_ref ->> 'fila'     as fila,
  pm.nombre                   as perfil_mapeo,
  pm.version                  as perfil_version,
  g.business_key
from canonico.gastos g
join canonico.partidas p on p.id = g.partida_id
left join ingesta.documentos d      on d.id  = g.documento_id
left join ingesta.perfiles_mapeo pm on pm.id = g.perfil_id
where g.conocido_hasta is null and g.vigente_hasta is null;
