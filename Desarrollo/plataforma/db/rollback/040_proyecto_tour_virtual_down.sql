-- =============================================================================
-- Rollback de 040 · Retira el recorrido virtual del proyecto
-- =============================================================================
-- Pierde la liga capturada a mano. No toca ningún otro dato del proyecto ni
-- ninguna tabla de dinero: la compuerta de validación tiene que dar idéntica.
-- =============================================================================

begin;

alter table canonico.proyectos
  drop constraint if exists proyectos_tour_virtual_url_https;

alter table canonico.proyectos
  drop column if exists tour_virtual_url;

commit;
