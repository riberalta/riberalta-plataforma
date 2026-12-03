-- =============================================================================
-- Rollback de 045 · quita v_estado_cuenta_unidad y deja v_cobranza_unidad
-- como la definió la 019
-- =============================================================================
-- `create or replace view` no puede quitar columnas, así que v_cobranza_unidad
-- se tira y se recrea tal cual (019). Dos vistas, sin datos propios: revertir
-- es seguro en cualquier momento. Los privilegios se vuelven a otorgar porque
-- `drop` los pierde.
-- =============================================================================

begin;

drop view if exists lectura.v_estado_cuenta_unidad;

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
  round(100.0 * u.cobrado / nullif(u.precio_lista, 0), 2) as avance_pct
from lectura.v_unidades u;

comment on view lectura.v_cobranza_unidad is
  'Avance de cobro por unidad. `avance_pct` es NULL sin precio de lista —no cero— y puede pasar de 100: las unidades con sobrepago no se truncan.';

grant select on lectura.v_cobranza_unidad to authenticated;
grant select on lectura.v_cobranza_unidad to service_role;

commit;
