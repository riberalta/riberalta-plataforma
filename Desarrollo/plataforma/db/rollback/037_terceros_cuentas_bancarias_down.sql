-- =============================================================================
-- Rollback de 037 · Retira las cuentas bancarias de proveedores
-- =============================================================================
-- 🚨 **PIERDE DATOS que no vienen de ningún archivo:** las cuentas capturadas
-- a mano por un owner/admin. Si ya hay filas en producción, exporta antes de
-- correr esto:
--
--   psql "$URL" -c "\copy (
--     select id, organizacion_id, tercero_id, banco, titular, clabe,
--            numero_cuenta, alias, activa, nota, creado_por, creado_en
--       from canonico.terceros_cuentas_bancarias
--   ) to '~/respaldos/terceros_cuentas_bancarias-\$(date +%F).csv' csv header"
--
-- Lo que este rollback SÍ garantiza: no toca `canonico.terceros` ni ninguna
-- tabla de dinero. La compuerta de validación tiene que dar idéntica después
-- de revertir.
-- =============================================================================

begin;

drop trigger if exists t_terceros_cuentas_bancarias_actualizado on canonico.terceros_cuentas_bancarias;

drop policy if exists terceros_cuentas_bancarias_escritura on canonico.terceros_cuentas_bancarias;
drop policy if exists terceros_cuentas_bancarias_lectura   on canonico.terceros_cuentas_bancarias;

drop table if exists canonico.terceros_cuentas_bancarias;

commit;
