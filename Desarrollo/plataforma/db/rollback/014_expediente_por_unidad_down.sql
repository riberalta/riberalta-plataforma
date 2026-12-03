-- =============================================================================
-- Rollback de 014 · Quita el expediente por unidad
-- =============================================================================
-- 🚨 **ESTE ROLLBACK SÍ PIERDE DATOS.** A diferencia del de la 017, que solo
-- movía privilegios, aquí se borran dos columnas:
--
--   unidad_venta_id   a qué unidad pertenecía cada archivo del expediente
--   categoria         dónde se pintaba
--
-- Los archivos **siguen en Supabase Storage** —esto no los toca— pero la fila
-- de `ingesta.documentos` deja de saber a qué unidad correspondían. En la
-- práctica: el expediente se vacía y los objetos quedan huérfanos en el bucket,
-- pagando almacenamiento y sin forma de reconstruir a qué unidad iban.
--
-- **Antes de correr esto contra producción, exporta lo que se va a perder:**
--
--   psql "$URL" -c "\copy (
--     select id, unidad_venta_id, categoria, nombre_archivo, ruta_storage
--       from ingesta.documentos where unidad_venta_id is not null
--   ) to '~/respaldos/expediente-$(date +%F).csv' csv header"
--
-- 🛑 Ese CSV lleva nombres de archivo que pueden incluir el nombre del
-- comprador. Fuera del repo y con permisos 600, como todo lo de
-- `~/.config/riberalta/`.
--
-- El protocolo completo está en `rollback/PROTOCOLO.md`.
--
-- -----------------------------------------------------------------------------
-- Orden inverso al de la migración, con IF EXISTS en todo
-- -----------------------------------------------------------------------------
-- Primero el índice, luego la restricción, luego las columnas, al final el tipo.
-- El tipo va al último porque las columnas dependen de él.
-- =============================================================================

drop index if exists ingesta.documentos_unidad_venta_idx;

alter table if exists ingesta.documentos
  drop constraint if exists documentos_expediente_completo;

alter table if exists ingesta.documentos
  drop column if exists categoria;

alter table if exists ingesta.documentos
  drop column if exists unidad_venta_id;

-- Se deja caer entero, que es justamente la razón de haberlo creado aparte en
-- vez de agregarle valores a `ingesta.tipo_documento`: de un enum existente no
-- se pueden quitar valores, y esto habría sido irreversible.
drop type if exists ingesta.categoria_medio;
