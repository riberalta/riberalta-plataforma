-- =============================================================================
-- Rollback de 031 · Restaura la definición de la 029 (un renglón por estado)
-- =============================================================================

begin;

drop view if exists lectura.v_totales_de_corrida;

create view lectura.v_totales_de_corrida
with (security_invoker = true) as
select
  r.proyecto_id,
  r.corrida_id,
  r.hoja,
  r.destino,
  r.estado,
  count(*)                                                        as renglones,
  count(*) filter (where jsonb_typeof(r.propuesta -> 'monto') not in ('number', 'string')
                      or (r.propuesta ->> 'monto') !~ '^-?[0-9]+(\.[0-9]+)?$') as sin_monto,
  coalesce(sum(
    case when (r.propuesta ->> 'monto') ~ '^-?[0-9]+(\.[0-9]+)?$'
         then (r.propuesta ->> 'monto')::numeric
    end
  ), 0)                                                           as monto
from ingesta.renglones r
group by r.proyecto_id, r.corrida_id, r.hoja, r.destino, r.estado;

commit;
