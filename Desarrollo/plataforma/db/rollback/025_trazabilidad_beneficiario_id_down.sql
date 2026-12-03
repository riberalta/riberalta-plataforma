-- =============================================================================
-- Rollback de 025 · Devuelve `v_trazabilidad_gastos` a como la dejó la 016
-- =============================================================================
-- **No pierde datos**: `beneficiario_id` y `contrato_id` viven en
-- `canonico.gastos` y esta vista solo dejaba de mostrarlas. Revertir no borra
-- una asignación de contrato ni un beneficiario; los deja fuera de la
-- trazabilidad.
--
-- ⚠️ **Lo que sí rompe es la ficha del contratista.** Sin `beneficiario_id`, la
-- única forma de listar los pagos de un contratista vuelve a ser por nombre, y
-- eso **fusiona a los terceros duplicados** —Arozarena, Schatz, De la Selva,
-- AHE— en un solo renglón que suma de más. O sea que este rollback reabre a
-- propósito el defecto que la 025 evita. Es correcto para volver a un estado
-- conocido y es una razón para no dejarlo aplicado.
--
-- -----------------------------------------------------------------------------
-- Por qué es un `create or replace` completo y no un "quitar dos columnas"
-- -----------------------------------------------------------------------------
-- Postgres **deja agregar** columnas al final de una vista con `create or
-- replace`, pero **no quitarlas**. Para reducir la lista hay que soltar la vista
-- y volver a crearla, o —como aquí— reescribirla entera desde cero con `drop` +
-- `create`.
--
-- Va con `drop view` y no `drop … cascade`: verificado el 13-ago-2026, **nada
-- cuelga de esta vista**. Si algún día colgara, se quiere que el `drop` falle
-- ruidosamente y obligue a repensar el rollback, en vez de llevarse por delante
-- una vista que este archivo no sabe reconstruir.
--
-- El cuerpo que se restituye es **exactamente el de la 016**, verificado contra
-- `pg_get_viewdef` de producción antes de escribir la 025.
--
-- El protocolo completo está en `rollback/PROTOCOLO.md`.
-- =============================================================================

begin;

drop view if exists lectura.v_trazabilidad_gastos;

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
  g.business_key,
  g.partida_id,
  t.nombre                    as beneficiario
from canonico.gastos g
join canonico.partidas p on p.id = g.partida_id
left join ingesta.documentos d      on d.id  = g.documento_id
left join ingesta.perfiles_mapeo pm on pm.id = g.perfil_id
left join canonico.terceros t       on t.id  = g.beneficiario_id
where g.conocido_hasta is null and g.vigente_hasta is null;

comment on view lectura.v_trazabilidad_gastos is
  'De cada gasto, el archivo, la hoja y el renglón. `partida_id` permite filtrar por partida sin escribir su nombre en el código. `beneficiario` es null en los movimientos que no lo traen, no una cadena vacía.';

-- 🚨 `drop` + `create` **pierde los privilegios**, a diferencia de `create or
-- replace`. Sin estos dos grants la vista queda existiendo y comportándose como
-- inexistente, que es el peor de los dos fallos porque no da un error legible.
grant select on lectura.v_trazabilidad_gastos to authenticated;
grant select on lectura.v_trazabilidad_gastos to service_role;

commit;
