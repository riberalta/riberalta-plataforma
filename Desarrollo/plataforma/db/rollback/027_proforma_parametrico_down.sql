-- =============================================================================
-- Rollback de 027 · Retira el proforma paramétrico
-- =============================================================================
-- 🚨 Este rollback pierde datos, y son datos capturados a mano (el snapshot
-- inicial de cada proyecto, con la nota de metodología de cómo se calculó).
-- No se reconstruyen corriendo un ETL — hay que volver a correr el script de
-- siembra (`lib/sembrar-proforma.ts`, task 023 A.2) contra el archivo fuente.
--
-- Antes de correr esto contra producción, exporta la tabla:
--
--   psql "$URL" -c "\copy (select * from canonico.proforma_parametrico)
--     to '~/respaldos/proforma_parametrico-\$(date +%F).csv' csv header"
--
-- El protocolo completo está en `rollback/PROTOCOLO.md`.
-- =============================================================================

begin;

drop policy if exists proforma_parametrico_borrado       on canonico.proforma_parametrico;
drop policy if exists proforma_parametrico_actualizacion on canonico.proforma_parametrico;
drop policy if exists proforma_parametrico_insercion     on canonico.proforma_parametrico;
drop policy if exists proforma_parametrico_lectura       on canonico.proforma_parametrico;

alter table if exists canonico.proforma_parametrico
  drop constraint if exists proforma_parametrico_proyecto_uk;

drop table if exists canonico.proforma_parametrico;

commit;
