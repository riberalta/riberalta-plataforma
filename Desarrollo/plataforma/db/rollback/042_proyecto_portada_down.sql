-- =============================================================================
-- Rollback de 042 · Retira la portada del proyecto
-- =============================================================================
-- Pierde la referencia; el objeto en el bucket `expedientes` se queda (se
-- borra a mano si se quiere). No toca ningún otro dato.
-- =============================================================================

begin;

alter table canonico.proyectos
  drop constraint if exists proyectos_portada_ruta_propia;

alter table canonico.proyectos
  drop column if exists portada_ruta;

commit;
