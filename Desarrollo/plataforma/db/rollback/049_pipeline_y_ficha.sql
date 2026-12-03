-- =============================================================================
-- Rollback de 049 · pipeline de proyectos y ficha (task 065)
-- =============================================================================
-- Tira las dos tablas, las tres columnas de canonico.proyectos y el enum.
--
-- ⚠️ Se niega si hay proyectos fuera de 'activo': al revertir, un prospecto o
-- un descartado aparecería en el portafolio como proyecto en marcha. Pasarlos
-- a activo (o borrarlos) a mano primero. La ficha y la bitácora sí se pierden:
-- respaldarlas antes si ya tienen datos reales.
-- =============================================================================

begin;

do $$
begin
  if exists (select 1 from canonico.proyectos where estatus_pipeline <> 'activo') then
    raise exception 'Hay proyectos de pipeline (no activos): resolverlos antes de revertir la 049';
  end if;
end $$;

drop table if exists canonico.proyecto_ficha;
drop table if exists canonico.proyecto_estatus_historial;

alter table canonico.proyectos
  drop constraint if exists proyectos_descartado_con_motivo,
  drop column if exists estatus_cambiado_en,
  drop column if exists motivo_estatus,
  drop column if exists estatus_pipeline;

drop type if exists canonico.estatus_pipeline;

commit;
