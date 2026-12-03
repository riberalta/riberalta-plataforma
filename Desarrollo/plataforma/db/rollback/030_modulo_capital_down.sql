-- =============================================================================
-- Rollback de 030 · Regresa `documentos_modulo_check` a los ocho módulos
-- =============================================================================
-- Falla a propósito si ya existe un documento con `modulo = 'capital'`:
-- revertir una restricción no justifica borrar un documento del cliente.
-- =============================================================================

begin;

alter table ingesta.documentos
  drop constraint documentos_modulo_check;

alter table ingesta.documentos
  add constraint documentos_modulo_check
  check (modulo in ('gastos', 'cobranza', 'inventario', 'presupuesto',
                    'obra', 'licencias', 'terreno', 'contratos'));

commit;
