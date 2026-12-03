-- =============================================================================
-- Rollback de 029 · Retira v_totales_de_corrida
-- =============================================================================
-- Solo una vista, sin datos propios — revertir es seguro en cualquier momento.
-- =============================================================================

begin;

drop view if exists lectura.v_totales_de_corrida;

commit;
