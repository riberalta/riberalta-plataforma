-- =============================================================================
-- Rollback de 051 · Fachada comercial por proyecto
-- =============================================================================
-- Tira la vista, la columna `fachada_clave` (con su índice y su check) y la
-- tabla `canonico.fachadas`. PIERDE las geometrías cargadas y las claves
-- explícitas de unidad: están versionadas en `Desarrollo/plataforma/fachadas/`
-- (Fase 6) y se resubirían con `npm run fachada:subir`. No toca datos
-- financieros ni otras vistas.
--
-- Guarda: si hay geometrías o claves explícitas, el down se niega a borrarlas
-- en silencio; para forzarlo hay que vaciarlas antes a propósito.
-- =============================================================================

begin;

do $$
declare
  n_fachadas int;
  n_claves   int;
begin
  select count(*) into n_fachadas from canonico.fachadas;
  select count(*) into n_claves from canonico.unidades_venta where fachada_clave is not null;
  if n_fachadas > 0 or n_claves > 0 then
    raise exception
      'No se revierte la 051: hay % fachada(s) y % clave(s) de fachada. Respalda y vacía (delete from canonico.fachadas; update canonico.unidades_venta set fachada_clave = null) antes de revertir.',
      n_fachadas, n_claves;
  end if;
end $$;

drop view if exists lectura.v_fachada_unidades;

drop trigger if exists t_unidades_venta_clave_fachada on canonico.unidades_venta;
drop function if exists canonico.vigilar_clave_fachada();
drop index if exists canonico.unidades_venta_fachada_clave_uq;
alter table canonico.unidades_venta
  drop constraint if exists unidades_venta_fachada_clave_limpia;
alter table canonico.unidades_venta
  drop column if exists fachada_clave;

drop table if exists canonico.fachadas;

commit;
