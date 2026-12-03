-- =============================================================================
-- Rollback de 043 · Retira el mosaico sobre foto
-- =============================================================================
-- Pierde la referencia a la imagen y las posiciones; el objeto del bucket se
-- queda. No toca datos financieros.
-- =============================================================================

begin;

alter table canonico.unidades_venta
  drop constraint if exists unidades_venta_mosaico_posicion;
alter table canonico.unidades_venta
  drop column if exists mosaico_x,
  drop column if exists mosaico_y;

alter table canonico.proyectos
  drop constraint if exists proyectos_mosaico_ruta_propia;
alter table canonico.proyectos
  drop column if exists mosaico_ruta;

commit;
