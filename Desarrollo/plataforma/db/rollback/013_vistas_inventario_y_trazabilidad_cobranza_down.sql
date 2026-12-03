-- =============================================================================
-- Rollback de 013 · Quita las dos vistas nuevas y devuelve v_inventario
-- =============================================================================
-- Seguro de correr: no hay datos que perder, son tres vistas.
--
-- ⚠️ Si algo consume `precio_m2_ponderado` cuando esto corra, se queda sin esa
-- columna. Es el caso normal de un rollback y por eso va acompañado del suyo en
-- la aplicación.
-- =============================================================================

begin;

drop view if exists lectura.v_trazabilidad_cobranza;
drop view if exists lectura.v_unidad_composicion;

-- `v_inventario` como la dejó `009_vistas_lectura.sql`, sin la columna
-- ponderada al final.
--
-- ⚠️ `drop` y no `create or replace`: Postgres permite AGREGAR columnas al final
-- con `replace`, pero **no quitarlas** — falla con "cannot drop columns from
-- view". Va sin `cascade` a propósito: hoy nada depende de `v_inventario`
-- (`v_pyl` cuelga de `v_valor_proyecto`), y si algún día algo dependiera, es
-- preferible que este rollback falle ruidoso a que arrastre objetos consigo.
drop view lectura.v_inventario;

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

-- `drop view` se lleva los privilegios consigo; `create or replace` los habría
-- conservado. Sin esta línea la aplicación vería `v_inventario` como si no
-- existiera, y el dashboard entero se quedaría sin banda de totales.
grant select on lectura.v_inventario to authenticated;
grant select on lectura.v_inventario to service_role;

commit;
