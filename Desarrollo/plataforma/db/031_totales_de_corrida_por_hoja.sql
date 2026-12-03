-- =============================================================================
-- 031 · Rehace lectura.v_totales_de_corrida: un renglón por hoja
-- =============================================================================
-- Dos hallazgos del code review independiente de la 029 (4-sep-2026):
--
-- 1. HIGH — `sin_monto` nunca contaba el caso real. El extractor guarda
--    `propuesta = '{}'` en un renglón incompleto (task 022,
--    `lib/ingesta/extractor.ts`); ahí `propuesta -> 'monto'` es NULL,
--    `jsonb_typeof(NULL) not in (...)` es NULL, y un `filter (where NULL)`
--    no cuenta. La columna existía para "no esconder" justo eso, y lo
--    escondía. Ahora la ausencia de la llave cuenta como sin monto.
--
-- 2. MEDIUM — la vista daba un renglón por (hoja, destino, estado), y la
--    pantalla, para no sumar en TypeScript (regla 2), pintaba una fila por
--    estado. Tras una revisión normal quedan `aprobado` + `corregido` y quien
--    coteja contra su Excel tenía que sumar dos filas a mano — lo contrario
--    de lo que Alex pidió. Ahora el grano es (corrida, hoja, destino), con
--    lo que cuenta ya sumado por Postgres y los estados como conteos aparte.
--
-- Qué cuenta: todo menos `descartado`. Un `propuesto` (dudoso sin resolver)
-- cuenta y además se ve en `pendientes`, para que el total sea "lo que trae
-- esta hoja" y no cambie de tamaño a mitad de la revisión.
--
-- `create or replace view` no puede cambiar el grano ni quitar columnas: se
-- tira y se crea. El rollback restaura la definición exacta de la 029.
-- =============================================================================

begin;

drop view if exists lectura.v_totales_de_corrida;

create view lectura.v_totales_de_corrida
with (security_invoker = true) as
with renglon as (
  select
    r.proyecto_id,
    r.corrida_id,
    r.hoja,
    r.destino,
    r.estado,
    ((r.propuesta ->> 'monto') ~ '^-?[0-9]+(\.[0-9]+)?$') as tiene_monto,
    case when (r.propuesta ->> 'monto') ~ '^-?[0-9]+(\.[0-9]+)?$'
         then (r.propuesta ->> 'monto')::numeric
    end as monto
  from ingesta.renglones r
)
select
  proyecto_id,
  corrida_id,
  hoja,
  destino,
  count(*) filter (where estado <> 'descartado')                              as renglones,
  coalesce(sum(monto) filter (where estado <> 'descartado'), 0)               as monto,
  -- `coalesce(..., true)`: la llave ausente (propuesta vacía) es "sin monto".
  count(*) filter (where estado <> 'descartado' and not coalesce(tiene_monto, false)) as sin_monto,
  count(*) filter (where estado = 'propuesto')                                as pendientes,
  count(*) filter (where estado = 'descartado')                               as descartados
from renglon
group by proyecto_id, corrida_id, hoja, destino;

comment on view lectura.v_totales_de_corrida is
  'Task 029/031: por corrida, hoja y destino — renglones y suma de propuesta->>monto de todo lo que no está descartado, más cuántos van sin monto numérico, cuántos siguen propuestos y cuántos se descartaron. La pantalla no suma nada.';

commit;
