-- =============================================================================
-- 030 · `capital` como módulo de la zona de carga
-- =============================================================================
-- Task 030 (4-sep-2026). Alex revisó las ocho tarjetas de `/carga` por equipo
-- que las alimenta y faltaba la estructura de capital: socios, aportaciones y
-- distribuciones. El esquema ya la tiene desde la 007 (`inversionistas`,
-- `movimientos_capital`); lo que no había era un módulo de carga que la
-- alimente. Esta migración solo amplía la lista permitida en
-- `ingesta.documentos.modulo` (check de la 021, autonombrado
-- `documentos_modulo_check`); el perfil de mapeo y la pantalla son Fase 5.
--
-- Las llaves existentes no cambian aunque las etiquetas en pantalla sí
-- (`gastos` sigue siendo el Modelo Financiero): hay documentos en producción
-- con esos valores, y renombrar una llave sería reescribir hechos por
-- estética.
--
-- Rollback: vuelve al check de ocho. Si ya hubiera documentos con
-- `modulo = 'capital'`, el rollback falla a propósito — no se borra un
-- documento del cliente para poder revertir una restricción.
-- =============================================================================

begin;

alter table ingesta.documentos
  drop constraint documentos_modulo_check;

alter table ingesta.documentos
  add constraint documentos_modulo_check
  check (modulo in ('gastos', 'cobranza', 'inventario', 'presupuesto',
                    'obra', 'licencias', 'terreno', 'contratos', 'capital'));

comment on column ingesta.documentos.modulo is
  'Módulo de la zona de carga al que se subió el documento (task 009 §9; capital desde la 030). Las etiquetas viven en lib/carga.ts::INFO_MODULOS_CARGA; aquí solo las llaves.';

commit;
