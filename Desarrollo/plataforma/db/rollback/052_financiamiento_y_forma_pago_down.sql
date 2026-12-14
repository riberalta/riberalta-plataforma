-- =============================================================================
-- Rollback de 052 · P&L con financiamiento y trazabilidad sin forma_pago
-- =============================================================================
-- Deja las dos vistas como estaban antes de la 052: v_resumen_proyecto con el
-- cuerpo de la 041 (el presupuesto total, financiamiento incluido) y
-- v_trazabilidad_cobranza con el de la 013 (sin `forma_pago`).
--
-- No toca datos. Seguro de correr: son vistas. `v_trazabilidad_cobranza` se tira
-- y se recrea porque `create or replace` no puede quitar una columna; ninguna
-- OTRA vista depende de ella (verificado en pg_depend). Sí depende el CÓDIGO:
-- `lib/queries/lectura.ts` (trazabilidadDeCobranzaDeUnidad) y el esquema de
-- Drizzle leen `v_trazabilidad_cobranza.forma_pago`, así que revertir con el
-- código nuevo desplegado rompe la ficha de unidad. Desplegar antes el código
-- anterior (o el que no lee esa columna).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- v_resumen_proyecto (041)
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
-- v_trazabilidad_cobranza (013), sin forma_pago
-- -----------------------------------------------------------------------------
drop view if exists lectura.v_trazabilidad_cobranza;

create view lectura.v_trazabilidad_cobranza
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
  pr.business_key
from canonico.pagos_recibidos pr
left join canonico.unidades_venta uv on uv.id = pr.unidad_venta_id
left join canonico.terceros t        on t.id  = pr.cliente_id
left join ingesta.documentos d       on d.id  = pr.documento_id
left join ingesta.perfiles_mapeo pm  on pm.id = pr.perfil_id
where not pr.cancelado;

comment on view lectura.v_trazabilidad_cobranza is
  'De cada cobro, el archivo, la hoja y el renglón. Excluye cancelados, igual que v_cobranza: existe para explicar las cifras que están en pantalla, y esas no los cuentan. Los pagos sin unidad asignada SÍ aparecen, con `unidad` en null.';

grant select on lectura.v_trazabilidad_cobranza to authenticated, service_role;

commit;
