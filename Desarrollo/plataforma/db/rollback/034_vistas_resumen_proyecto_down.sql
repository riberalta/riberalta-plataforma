-- =============================================================================
-- Rollback de 034 · Retira v_resumen_proyecto y v_flujo_mensual_acumulado
-- =============================================================================
-- Dos vistas nuevas, sin datos propios que perder y sin nada colgando de
-- ellas todavía (el resumen del task 033 es la Fase 3, después de esto).
-- Revertir es seguro en cualquier momento. Orden inverso al de la migración:
-- primero la que depende (v_resumen_proyecto usa v_flujo_mensual_acumulado en
-- su lateral), aunque `drop view` no exige el orden porque ninguna vista
-- referencia a la otra vía dependencia de esquema (es una consulta, no una
-- vista sobre vista) — se revierte en orden inverso de todos modos, por
-- disciplina y para que el archivo lea igual de claro que la migración.
-- =============================================================================

begin;

drop view if exists lectura.v_resumen_proyecto;
drop view if exists lectura.v_flujo_mensual_acumulado;

commit;
