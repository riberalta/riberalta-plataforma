-- =============================================================================
-- Rollback de 016 · Devuelve las dos vistas a como las dejó la 009
-- =============================================================================
-- Seguro de correr: no hay datos que perder, son dos vistas.
--
-- ⚠️ Va con `drop … cascade` en `v_egresos_por_partida` y **no** con
-- `create or replace`: Postgres permite AGREGAR columnas al final de una vista
-- con `replace`, pero **no quitarlas** —falla con "cannot drop columns from
-- view"—. De `v_egresos_por_partida` cuelgan **dos** vistas, `v_pyl` y
-- `v_real_vs_presupuesto`, así que el `cascade` se lleva las dos y hay que
-- reconstruirlas. Que eran dos y no una lo descubrió el ciclo de prueba, no la
-- lectura del código.
--
-- `v_trazabilidad_gastos` no tiene dependientes, así que su `drop` va sin
-- `cascade` a propósito: si algún día algo dependiera de ella, es preferible
-- que este rollback falle ruidoso a que arrastre objetos consigo.
--
-- `v_pyl` y `v_real_vs_presupuesto` se recrean **como las dejó la 009**, que es
-- su única versión: ninguna migración posterior las tocó.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. `terceros_lectura` sin la rama de proveedores
-- -----------------------------------------------------------------------------
-- Vuelve a las tres ramas de la 008. **Revertir esto le quita a la contadora la
-- capacidad de ver a quién se le pagó**, que es lo que la 016 vino a darle: si
-- se revierte con la página de egresos desplegada, la columna de beneficiario
-- se vacía sin dar error. Es el caso normal de un rollback y por eso va
-- acompañado del suyo en la aplicación.
drop policy terceros_lectura on canonico.terceros;

create policy terceros_lectura on canonico.terceros
  for select using (
    organizacion_id = canonico.org_actual()
    and (
      canonico.es_personal_interno()
      or exists (
        select 1 from canonico.unidades_venta uv
        where uv.cliente_id = terceros.id
          and uv.proyecto_id in (select canonico.proyectos_visibles())
      )
      or exists (
        select 1 from canonico.inversionistas i
        where i.tercero_id = terceros.id
          and i.proyecto_id in (select canonico.proyectos_visibles())
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 1. Trazabilidad de gastos, sin `partida_id` ni `beneficiario`
-- -----------------------------------------------------------------------------
drop view lectura.v_trazabilidad_gastos;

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

-- -----------------------------------------------------------------------------
-- 2. Egresos por partida sin `pct_del_total`, y sus dos dependientes detrás
-- -----------------------------------------------------------------------------
drop view lectura.v_egresos_por_partida cascade;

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

-- `v_real_vs_presupuesto` también cayó con el `cascade`. Se recrea igual que en
-- la 009.
--
-- 🚨 **Este bloque faltaba y lo encontró el ciclo aplicar → revertir → aplicar**,
-- que es exactamente para lo que existe. La primera versión de este rollback
-- solo reconstruía `v_pyl`, así que revertir la 016 **destruía**
-- `v_real_vs_presupuesto` sin reponerla: la vista que la página de egresos
-- necesita para su forma con baseline habría desaparecido en silencio. De
-- `v_egresos_por_partida` cuelgan **dos** vistas, no una.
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

-- `v_pyl` cayó con el `cascade`. Se recrea igual que en la 009.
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
grant select on lectura.v_egresos_por_partida  to authenticated;
grant select on lectura.v_trazabilidad_gastos  to authenticated;
grant select on lectura.v_real_vs_presupuesto  to authenticated;
grant select on lectura.v_pyl                  to authenticated;

grant select on lectura.v_egresos_por_partida  to service_role;
grant select on lectura.v_trazabilidad_gastos  to service_role;
grant select on lectura.v_real_vs_presupuesto  to service_role;
grant select on lectura.v_pyl                  to service_role;

commit;
