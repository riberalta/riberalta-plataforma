-- =============================================================================
-- Rollback de 024 · Retira contratos de obra y el catálogo de proveedores
-- =============================================================================
-- 🚨 **ESTE ROLLBACK PIERDE DATOS, y son datos que no vienen de ningún archivo.**
--
--   canonico.contratos_obra    la tabla entera, con las condiciones pactadas
--   canonico.gastos.contrato_id  qué pago corresponde a qué contrato
--
-- La diferencia con los rollbacks anteriores de esta serie importa: lo de
-- `gastos`, `unidades_venta` o `pagos_recibidos` se puede reconstruir volviendo a
-- correr el ETL sobre el consolidado del cliente. **Esto no.** Los contratos se
-- capturan a mano —monto, anticipo, retención, fechas— leyendo tres PDF que no
-- están en la base, y la asignación de los 75 pagos a sus contratos es criterio
-- humano que tampoco está escrito en ninguna otra parte. Perderlo es rehacer una
-- tarde de trabajo con los documentos enfrente.
--
-- **Antes de correr esto contra producción, exporta las dos cosas:**
--
--   psql "$URL" -c "\copy (
--     select id, proyecto_id, tercero_id, partida_id, codigo, descripcion,
--            monto_contratado, anticipo_pct, retencion_pct, fecha_firma,
--            fecha_inicio, fecha_fin_pactada, estatus, nota, business_key,
--            vigente_desde, vigente_hasta, conocido_desde, conocido_hasta,
--            reemplaza_a
--       from canonico.contratos_obra
--   ) to '~/respaldos/contratos_obra-\$(date +%F).csv' csv header"
--
--   psql "\$URL" -c "\copy (
--     select id, proyecto_id, contrato_id, business_key, monto, fecha
--       from canonico.gastos
--      where contrato_id is not null
--   ) to '~/respaldos/gastos_contrato-\$(date +%F).csv' csv header"
--
-- 🛑 El segundo lleva montos y el primero nombres de contratistas —varios son
-- personas físicas—. Fuera del repo y con permisos 600, como todo lo de
-- `~/.config/riberalta/`. Regla 7 del proyecto.
--
-- -----------------------------------------------------------------------------
-- Lo que este rollback SÍ garantiza
-- -----------------------------------------------------------------------------
-- No mueve un peso de lo canónico. `contrato_id` es dato nuevo y nulable: al
-- soltarlo, los 455 gastos conservan su monto, su fecha, su partida y su
-- beneficiario intactos. **La compuerta de validación tiene que dar idéntica
-- después de revertir**, y eso es lo que hay que verificar para darlo por bueno,
-- no el código de salida.
--
-- El protocolo completo está en `rollback/PROTOCOLO.md`.
--
-- -----------------------------------------------------------------------------
-- Orden inverso al de la migración
-- -----------------------------------------------------------------------------
-- Las vistas antes que la tabla —`v_contratos_obra` depende de ella y sin
-- `cascade` Postgres se niega—, la llave foránea antes que el único al que
-- apunta, y el tipo enum al final, cuando ya no queda columna que lo use.
-- =============================================================================

begin;

-- 6 y 5. Las vistas. Van primero: `v_contratos_obra` lee `contratos_obra` y
-- `v_proveedores` lee `gastos`, así que soltar la tabla o la columna con ellas
-- puestas obligaría a un `cascade` que se llevaría por delante cosas que este
-- rollback no debe tocar.
drop view if exists lectura.v_contratos_obra;
drop view if exists lectura.v_proveedores;

-- 4. Las políticas. `drop table` se las llevaría, pero se escriben explícitas
-- para que revertir deje el mismo inventario de políticas que había antes —es lo
-- que compara la huella md5 de `pg_policies` que usa el ciclo de la 018—.
drop policy if exists contratos_obra_borrado       on canonico.contratos_obra;
drop policy if exists contratos_obra_actualizacion on canonico.contratos_obra;
drop policy if exists contratos_obra_insercion     on canonico.contratos_obra;
drop policy if exists contratos_obra_lectura       on canonico.contratos_obra;

-- 3. El vínculo pago ↔ contrato.
--
-- La FK compuesta primero, luego su índice, y al final la columna. `drop column`
-- se llevaría la FK por delante, pero el orden explícito deja el rollback
-- legible y no depende de un efecto colateral.
alter table if exists canonico.gastos
  drop constraint if exists gastos_contrato_proyecto_fk;

drop index if exists canonico.gastos_contrato_idx;

alter table if exists canonico.gastos
  drop column if exists contrato_id;

-- 2. La tabla y el único que sostenía la llave compuesta.
--
-- El único se suelta **después** de la FK de arriba: al revés, Postgres se niega
-- porque la llave todavía depende de él. Aquí da igual porque la tabla se va
-- entera, pero se escribe en el orden correcto por si alguien reusa el fragmento.
alter table if exists canonico.contratos_obra
  drop constraint if exists contratos_obra_id_proyecto_uk;

drop table if exists canonico.contratos_obra;

-- 1. El enum, cuando ya no queda columna que lo use.
--
-- ⚠️ Soltar un tipo es de lo poco irreversible que hay aquí: volver a crearlo es
-- trivial, pero cualquier dato que lo usara ya se fue con la tabla.
drop type if exists canonico.estatus_contrato;

commit;
