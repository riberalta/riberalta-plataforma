-- =============================================================================
-- Rollback de 036 · Retira las instrucciones editables del asistente
-- =============================================================================
-- 🚨 **PIERDE DATOS que no vienen de ningún archivo:** el historial completo
-- de instrucciones que un owner/admin haya guardado. Si ya hay filas en
-- producción, exporta antes de correr esto:
--
--   psql "$URL" -c "\copy (
--     select id, organizacion_id, texto, creado_por, creado_en
--       from canonico.asistente_instrucciones
--   ) to '~/respaldos/asistente_instrucciones-\$(date +%F).csv' csv header"
--
-- Lo que este rollback SÍ garantiza: no toca `canonico.organizaciones` ni
-- `canonico.usuarios`, y no mueve un peso de la capa financiera. La
-- compuerta de validación tiene que dar idéntica después de revertir.
-- =============================================================================

begin;

drop policy if exists asistente_instrucciones_insercion on canonico.asistente_instrucciones;
drop policy if exists asistente_instrucciones_lectura   on canonico.asistente_instrucciones;

drop table if exists canonico.asistente_instrucciones;

commit;
