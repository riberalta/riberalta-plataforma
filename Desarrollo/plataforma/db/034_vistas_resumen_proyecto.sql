-- =============================================================================
-- 034 · Resumen del proyecto al estilo "Rancho Las Águilas" — dos vistas
-- =============================================================================
-- Sale del task 033. El cliente compartió su propio tablero (Águilas, hoja de
-- Google con cara) y quiere el resumen de San Jerónimo "lo más similar", para
-- el wow de la próxima demo. La forma cambia (KPIs con acento, mosaico,
-- narrativa); los datos no: regla 2 del proyecto, ninguna cifra nueva se
-- calcula en TypeScript — si el resumen la necesita, es columna de vista.
--
-- Dos vistas, sin tocar ninguna existente:
--   1. lectura.v_flujo_mensual_acumulado — el flujo de v_flujo_mensual (009),
--      acumulado mes a mes, con un acumulado "operativo" que excluye capital y
--      préstamos (decisión de Alex, task 033 §6.6: el KPI de capital requerido
--      usa el operativo, como Águilas).
--   2. lectura.v_resumen_proyecto — una fila por proyecto con los ocho KPIs y
--      los datos del panel de meta de ventas y punto de equilibrio.
--
-- `security_invoker = true` en las dos, mismo trato que las de la 009. No hace
-- falta ningún `grant` nuevo: `010_grants.sql` ya otorga `select` a
-- `authenticated` sobre "all tables in schema lectura", y eso alcanza a
-- cualquier vista que se cree después.
--
-- ⚠️ No depende de la 033 (fusión de terceros duplicados, escrita y sin
-- aplicar). Verificado en desechable en los dos órdenes — con la 033 aplicada
-- y sin ella — porque el número de aplicación no implica dependencia de datos.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. lectura.v_flujo_mensual_acumulado
-- -----------------------------------------------------------------------------
-- Una fila por (proyecto, mes). `acumulado` es la suma corrida de TODO
-- concepto (igual que v_caja_por_cuenta/v_flujo_mensual: sin máscara de
-- costos, porque no es una cifra de utilidad — es efectivo). `acumulado_
-- operativo` excluye aportación/retorno de capital, traspasos internos y
-- movimientos de préstamo: es la exposición real del proyecto sin el efecto
-- de cómo se financió, que es lo que Águilas llama "capital requerido".
--
-- `neto_operativo` puede ser null en un mes que solo tuvo, por ejemplo,
-- aportación de capital y ningún cobro/gasto operativo — el `coalesce` está en
-- la suma de ventana, no en la columna, para no fabricar un cero en el mes
-- suelto y sí mantener el acumulado corriendo.
create view lectura.v_flujo_mensual_acumulado
with (security_invoker = true) as
with por_mes as (
  select
    proyecto_id,
    mes,
    sum(monto) filter (where monto > 0)                                    as ingresos,
    sum(monto) filter (where monto < 0)                                    as egresos,
    sum(monto)                                                             as neto,
    sum(monto) filter (where concepto in ('cobranza', 'egreso_operativo')) as neto_operativo
  from lectura.v_flujo_mensual
  group by 1, 2
)
select
  proyecto_id,
  mes,
  coalesce(ingresos, 0) as ingresos,
  coalesce(egresos, 0)  as egresos,
  neto,
  sum(neto) over (
    partition by proyecto_id order by mes
    rows between unbounded preceding and current row
  ) as acumulado,
  sum(coalesce(neto_operativo, 0)) over (
    partition by proyecto_id order by mes
    rows between unbounded preceding and current row
  ) as acumulado_operativo
from por_mes;

comment on view lectura.v_flujo_mensual_acumulado is
  'Acumulado corrido de lectura.v_flujo_mensual (009). acumulado_operativo excluye capital y préstamos — task 033 §6, decisión 6: el KPI de capital requerido usa el operativo, como Águilas.';

-- -----------------------------------------------------------------------------
-- 2. lectura.v_resumen_proyecto
-- -----------------------------------------------------------------------------
-- Una fila por proyecto (el mismo grano que v_valor_proyecto/v_pyl: solo
-- proyectos con al menos una unidad de venta producen fila, porque cuelga de
-- v_unidades). Regla de nulos igual que v_pyl: `case when`, no `coalesce` — un
-- dato ausente se ve como "—", nunca como 0 ni 100%.
--
-- `erogado_obra` y `costo_total`/`margen_sobre_obra_pct` pasan por
-- `canonico.puede_ver_costos()`, el mismo candado de v_pyl/v_real_vs_
-- presupuesto — no porque haya hoy una compuerta de costos entre roles
-- internos (la 011 la retiró), sino para no crear una segunda fuente de
-- verdad sobre cuándo un costo se puede ver. `capital_requerido` NO pasa por
-- ahí: es efectivo, no costo, mismo criterio que v_caja_por_cuenta.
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
  case when canonico.puede_ver_costos(v.proyecto_id)
        and coalesce(ca.erogado_obra, 0) <> 0 then
    round(100.0 * pyl.utilidad_neta / ca.erogado_obra, 2)
  end                                                                  as margen_sobre_obra_pct,
  case when pico.mes is not null then abs(least(0, pico.acumulado_operativo)) end as capital_requerido,
  pico.mes                                                              as mes_pico,
  cap.capital_aportado,
  cap.capital_comprometido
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
  'Los ocho KPIs y los datos de meta de ventas / punto de equilibrio del resumen estilo Águilas (task 033). costo_total, unidades_break_even, faltan_para_break_even y margen_sobre_obra_pct pasan por canonico.puede_ver_costos(); capital_requerido no, porque es efectivo (v_flujo_mensual_acumulado.acumulado_operativo), no costo.';

commit;
