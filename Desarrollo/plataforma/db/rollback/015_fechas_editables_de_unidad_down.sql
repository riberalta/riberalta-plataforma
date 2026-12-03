-- =============================================================================
-- Rollback de 015 · Quita `actualizado_por` y `fecha_escritura` de la lectura
-- =============================================================================
-- ⚠️ **Este rollback SÍ pierde datos**, y es el primero de la serie que lo hace.
-- Los anteriores tocaban vistas. `actualizado_por` guarda quién capturó cada
-- fecha desde la aplicación: al soltar la columna, esa autoría se va y no se
-- reconstruye desde ningún archivo, porque no vino de ningún archivo. Las fechas
-- en sí **no se pierden** —viven en `canonico.unidades_venta`, que esta
-- migración nunca tocó—; se pierde quién las escribió.
--
-- Si lo que se quiere es apagar la captura, se apaga en la aplicación. Esto es
-- para revertir la migración, que es otra cosa.
--
-- ⚠️ **Va con `cascade` y reconstruye cuatro vistas.** Postgres permite agregar
-- columnas al final de una vista con `create or replace`, pero **no quitarlas**:
-- falla con "cannot drop columns from view". Y de `v_unidades` cuelga media capa
-- de lectura —`v_inventario` y `v_valor_proyecto`, y de esta última `v_pyl`—,
-- así que hay que tirarlas y volverlas a levantar en orden.
--
-- Las tres que se reconstruyen quedan **como estaban después de la 013**, no
-- como las dejó la 009: `v_inventario` conserva `precio_m2_ponderado`. Este
-- rollback deshace la 015 y nada más.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. La autoría
-- -----------------------------------------------------------------------------
alter table canonico.unidades_venta
  drop column if exists actualizado_por;

-- -----------------------------------------------------------------------------
-- 2. La capa de lectura, de v_unidades para abajo
-- -----------------------------------------------------------------------------
drop view lectura.v_unidades cascade;

-- 2.1 · `v_unidades` como la dejó la 009, sin `fecha_escritura` al final.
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

-- 2.2 · `v_inventario` **con** `precio_m2_ponderado`: así la dejó la 013.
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
  round(sum(precio_lista) / nullif(sum(m2_total), 0), 2)         as precio_m2_ponderado
from lectura.v_unidades
group by proyecto_id;

-- 2.3 · `v_valor_proyecto`, sin cambios desde la 009.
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

-- 2.4 · `v_pyl`, sin cambios desde la 009. Cayó por el `cascade` de arriba.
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
-- Privilegios
-- -----------------------------------------------------------------------------
-- `drop` se llevó los privilegios de las cuatro. Sin esto, la aplicación las ve
-- como si no existieran y el dashboard entero se queda en blanco — que es el
-- modo más caro de descubrir que faltaba un `grant`.
grant select on lectura.v_unidades        to authenticated;
grant select on lectura.v_inventario      to authenticated;
grant select on lectura.v_valor_proyecto  to authenticated;
grant select on lectura.v_pyl             to authenticated;

grant select on lectura.v_unidades        to service_role;
grant select on lectura.v_inventario      to service_role;
grant select on lectura.v_valor_proyecto  to service_role;
grant select on lectura.v_pyl             to service_role;

commit;
