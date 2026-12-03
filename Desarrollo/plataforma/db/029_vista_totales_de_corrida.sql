-- =============================================================================
-- 029 · Totales de staging por corrida: lectura.v_totales_de_corrida
-- =============================================================================
-- Sale del task 029 (4-sep-2026). Alex, revisando Mes 03 en la bandeja:
-- "agrégame un total para confirmar visualmente el monto". La bandeja lista
-- 52 renglones con su monto y no dice cuánto suman.
--
-- Es una vista y no un `reduce` en la pantalla — regla 2 del proyecto
-- ("ninguna métrica se calcula en TypeScript, todo se agrega en Postgres").
-- Mismo trato que `v_caja_por_cuenta` (028): `security_invoker = true`.
--
-- Un renglón por (corrida, hoja, destino, estado): la pantalla decide qué
-- estados cuenta (hoy: todo menos `descartado`) y los muestra por hoja, sin
-- sumar gastos con ingresos — ese cruce no tiene sentido de negocio y no se
-- ofrece. Si algún día hace falta "el total de la corrida", es otra columna
-- aquí, no una suma en la aplicación.
--
-- `monto` sale de `propuesta ->> 'monto'`, la misma llave que
-- `ingesta.aplicar_corrida` (026) usa para escribir en `canonico`. Un
-- renglón cuya propuesta no traiga monto numérico cuenta en `renglones` y
-- aporta cero al monto — se ve en `sin_monto`, no se esconde.
--
-- Lleva `proyecto_id` porque las puertas de `lib/db/alcance.ts` acotan las
-- vistas de `lectura` por esa columna (`VistaAcotable`); `renglones` la tiene
-- desde la 021.
-- =============================================================================

begin;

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

comment on view lectura.v_totales_de_corrida is
  'Task 029: renglones y suma de propuesta->>monto por corrida, hoja, destino y estado de staging. Para el total de la bandeja de revisión; la pantalla no suma nada.';

commit;
