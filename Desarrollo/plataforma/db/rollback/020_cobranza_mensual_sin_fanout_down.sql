-- =============================================================================
-- Rollback de la 020 · devuelve `v_cobranza_mensual` a la forma de la 019
-- =============================================================================
-- ⚠️ **Esto restituye un defecto conocido**, y hay que decirlo aquí para que
-- nadie lo corra sin saberlo: la versión de la 019 duplica `programado` cuando
-- una cuota se paga en varios abonos, y cuenta el `recibido` en el mes
-- programado en vez del mes en que entró el dinero.
--
-- Se escribe igual porque un rollback que no restituye el estado anterior no es
-- un rollback. Mientras `canonico.plan_pagos` esté vacío las dos versiones
-- producen exactamente las mismas cifras, así que revertir es seguro hoy; deja
-- de serlo el día que exista un plan de pagos.
--
-- Es copia literal del cuerpo de `019_vistas_cobranza.sql`, sin sus comentarios.
-- =============================================================================

begin;

create or replace view lectura.v_cobranza_mensual
with (security_invoker = true) as
select
  coalesce(pl.proyecto_id, pr.proyecto_id) as proyecto_id,
  date_trunc('month', coalesce(pl.fecha_programada, pr.fecha_recibido))::date as mes,
  count(pr.id)                                                as pagos,
  count(pr.id) filter (where pr.unidad_venta_id is null)      as pagos_sin_unidad,
  coalesce(sum(pl.monto), 0)                                  as programado,
  coalesce(sum(pr.monto), 0)                                  as recibido,
  coalesce(
    sum(pr.monto) filter (where pr.unidad_venta_id is null), 0
  )                                                           as recibido_sin_unidad,
  coalesce(sum(pr.monto), 0) - coalesce(sum(pl.monto), 0)     as diferencia
from (
  select * from canonico.plan_pagos
  where conocido_hasta is null and vigente_hasta is null
) pl
full outer join (
  select * from canonico.pagos_recibidos where not cancelado
) pr on pr.plan_pago_id = pl.id
group by 1, 2;

commit;
