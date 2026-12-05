-- =============================================================================
-- 052 · P&L de proyecto sin financiamiento · forma_pago en la trazabilidad de cobranza
-- =============================================================================
-- Task 066, Fase 3 (Rubén Darío 71), 4-dic-2026.
--
-- ⚠️ El código de la app lee `v_trazabilidad_cobranza.forma_pago` (lib/queries/lectura.ts):
-- el PR de la Fase 3 no se fusiona antes de aplicar esta migración, y revertirla exige
-- desplegar antes el código anterior. Cambia la utilidad proyectada de San Jerónimo.
--
-- 1. D4 (decisión de Alberto): en `lectura.v_resumen_proyecto`, las partidas de
--    naturaleza `financiamiento` —en RD71 "Préstamos y desinversiones": el
--    principal que entra y se devuelve— NO restan de la utilidad proyectada.
--    `otro` (impuestos) sí resta. Con baseline (presupuesto), lo que cambia es
--    el término "presupuesto" de seis columnas, que pasa de `presupuestado_total`
--    a `presupuestado_pl` (= el mismo total sin las partidas `financiamiento`):
--      · utilidad_proyectada, margen_proyectado_pct, margen_sobre_obra_pct
--      · costo_total, unidades_break_even, faltan_para_break_even
--        (el punto de equilibrio compara COSTO contra precio promedio; el
--        principal de un préstamo no es costo)
--    No cambian: `precio_promedio_unidad` (= valor_total / unidades_venta: las
--    aportadas están en los dos lados, así que es el promedio del inventario),
--    ingreso_firme/apartado/disponible (ya excluyen las aportadas), `pct_cobrado`
--    (cobrado / vendido) ni nada que no lea el presupuesto. `v_pyl` tampoco: es
--    la utilidad A LA FECHA (gastos reales) y sigue siendo la de siempre.
--    Sin baseline las columnas caen a v_pyl, como antes.
--
--    ⚠️ Cualquier proyecto con partidas de naturaleza `financiamiento` en su
--    presupuesto verá otra utilidad proyectada, margen y punto de equilibrio. El
--    perfil de San Jerónimo mapea "Gasto Financiero" a `financiamiento`: si ese
--    gasto son INTERESES (un costo real), la regla de D4 los dejaría fuera del
--    P&L de ese proyecto. Hoy ningún proyecto de producción tiene presupuesto con
--    esa naturaleza (verificar antes de aplicar); si lo tuviera, decidir si los
--    intereses van en otra naturaleza.
--
-- 2. `lectura.v_trazabilidad_cobranza` gana `forma_pago` AL FINAL, para poder
--    ver en la trazabilidad qué pago fue especie/permuta (050) y cuál caja.
--
-- IDÉNTICO SIN FINANCIAMIENTO: `presupuestado_pl` = `sum(presupuestado)` con un
-- filtro que no excluye nada cuando no hay partidas `financiamiento` (nulos
-- incluidos), y la columna nueva de la trazabilidad solo se agrega. Probado con
-- md5 de las vistas antes y después en la desechable y con
-- `pruebas/prueba_052_financiamiento.sql` (caso con y sin `financiamiento`).
--
-- Cada vista conserva su cuerpo EXACTO (041 v_resumen_proyecto, 013
-- v_trazabilidad_cobranza) y cambia solo lo marcado con `052:`.
-- ROLLBACK (rollback/052_financiamiento_y_forma_pago_down.sql): restaura 041 y 013.
-- La trazabilidad se tira y se recrea (no se puede quitar una columna con
-- `create or replace`); nada depende de ella.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- v_resumen_proyecto (cuerpo de la 041)
-- -----------------------------------------------------------------------------
create or replace view lectura.v_resumen_proyecto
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
    -- 052 (D4): el presupuesto que sí es costo del P&L. Una partida de
    -- naturaleza `financiamiento` (en RD71, "Préstamos y desinversiones": el
    -- principal que se pide y se devuelve) no resta de la utilidad. Sin
    -- partidas `financiamiento` es idéntico a presupuestado_total en toda rama
    -- que lo usa (solo se lee con presupuestado_total > 0; el coalesce cubre el
    -- presupuesto que fuera TODO financiamiento: utilidad = valor). `is distinct
    -- from` conserva las partidas sin naturaleza.
    -- Criterio de "hay presupuesto" (SIN cambio, a propósito): sigue siendo
    -- `presupuestado_total > 0`, el de la 041. Borde documentado y probado
    -- (prueba_052, caso J): si el total es <= 0 por un financiamiento NEGATIVO
    -- mayor que el costo, el proyecto cae a lo real (v_pyl) aunque `presupuestado_pl`
    -- sea > 0. Cambiar el criterio movería proyectos existentes.
    coalesce(sum(rp.presupuestado) filter (where p.naturaleza is distinct from 'financiamiento'), 0) as presupuestado_pl,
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
         then ca.presupuestado_pl  -- 052: sin financiamiento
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
            then ca.presupuestado_pl  -- 052: sin financiamiento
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
              then ca.presupuestado_pl  -- 052: sin financiamiento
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
        round(100.0 * (v.valor_total - ca.presupuestado_pl) / ca.presupuestado_obra, 2)  -- 052: sin financiamiento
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
         then v.valor_total - ca.presupuestado_pl  -- 052: sin financiamiento
         else pyl.utilidad_neta
    end
  end                                                                  as utilidad_proyectada,
  case when canonico.puede_ver_costos(v.proyecto_id) and v.valor_total <> 0 then
    case when coalesce(ca.presupuestado_total, 0) > 0
         then round(100.0 * (v.valor_total - ca.presupuestado_pl) / v.valor_total, 4)  -- 052: sin financiamiento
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
  '052 (D4): con baseline, las partidas de naturaleza financiamiento (principal de préstamos y desinversiones) no restan de costo_total, utilidad_proyectada, margen_proyectado_pct, margen_sobre_obra_pct ni del punto de equilibrio. v_pyl (utilidad a la fecha) no cambia. 041: utilidad_proyectada/margen_proyectado_pct (valor − presupuesto con baseline) y margen_sobre_obra_pct contra presupuesto de obra. Los ocho KPIs y los datos de meta de ventas / punto de equilibrio del resumen estilo Águilas (task 033). costo_total, unidades_break_even, faltan_para_break_even y margen_sobre_obra_pct pasan por canonico.puede_ver_costos(); capital_requerido no, porque es efectivo (v_flujo_mensual_acumulado.acumulado_operativo), no costo.';

-- -----------------------------------------------------------------------------
-- v_trazabilidad_cobranza (cuerpo de la 013) + forma_pago
-- -----------------------------------------------------------------------------
create or replace view lectura.v_trazabilidad_cobranza
with (security_invoker = true) as
select
  pr.id                          as pago_id,
  pr.proyecto_id,
  pr.unidad_venta_id,
  uv.etiqueta                    as unidad,
  pr.fecha_recibido              as fecha,
  pr.concepto::text              as concepto,
  pr.monto,
  t.nombre                       as cliente,
  pr.origen,
  d.nombre_archivo,
  pr.fuente_ref ->> 'hoja'       as hoja,
  pr.fuente_ref ->> 'fila'       as fila,
  pm.nombre                      as perfil_mapeo,
  pm.version                     as perfil_version,
  pr.business_key,
  -- 052: al final (create or replace no admite otra posición). `especie` y
  -- `permuta` (050) no son caja: la trazabilidad lista todos los pagos y esta
  -- columna dice cuáles.
  pr.forma_pago
from canonico.pagos_recibidos pr
left join canonico.unidades_venta uv on uv.id = pr.unidad_venta_id
left join canonico.terceros t        on t.id  = pr.cliente_id
left join ingesta.documentos d       on d.id  = pr.documento_id
left join ingesta.perfiles_mapeo pm  on pm.id = pr.perfil_id
where not pr.cancelado;

comment on view lectura.v_trazabilidad_cobranza is
  'De cada cobro, el archivo, la hoja y el renglón. Excluye cancelados, igual que v_cobranza: existe para explicar las cifras que están en pantalla, y esas no los cuentan. Los pagos sin unidad asignada SÍ aparecen, con `unidad` en null.';

grant select on lectura.v_resumen_proyecto        to authenticated, service_role;
grant select on lectura.v_trazabilidad_cobranza   to authenticated, service_role;

commit;
