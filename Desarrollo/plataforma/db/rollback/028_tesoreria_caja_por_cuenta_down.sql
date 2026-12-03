-- =============================================================================
-- Rollback de 028 · Retira v_caja_por_cuenta
-- =============================================================================
-- Solo una vista, sin datos propios que perder — revertir es seguro en
-- cualquier momento, no hay respaldo que hacer antes.
-- =============================================================================

begin;

drop view if exists lectura.v_caja_por_cuenta;

commit;
