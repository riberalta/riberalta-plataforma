-- =============================================================================
-- Rollback de 021 · Devuelve `ingesta` a como estaba antes del task 009
-- =============================================================================
-- 🚨 **ESTE ROLLBACK PIERDE DATOS**, y hay que saber cuáles:
--
--   renglones.proyecto_id     se borra la columna entera
--   corridas.paso             en qué paso iba cada corrida
--   corridas.intentos         cuántas veces se había reintentado
--   corridas.ultimo_intento_en
--   documentos.modulo         por cuál tarjeta entró cada archivo
--
-- En la práctica, después de esto **la cola no sabe qué reencolar**: una corrida
-- a medias queda sin paso y sin contador, así que reencolarla significa
-- empezarla desde cero. Y la aplicación deja de compilar contra `renglones`,
-- que es el efecto que importa: sin `proyecto_id` esa tabla no es
-- `TablaAcotable` y ninguna puerta de `lib/db/alcance.ts` la acepta.
--
-- **Antes de correr esto contra producción, exporta lo que se va a perder:**
--
--   psql "$URL" -c "\copy (
--     select id, corrida_id, proyecto_id, hoja, fila, destino, business_key
--       from ingesta.renglones
--   ) to '~/respaldos/renglones-$(date +%F).csv' csv header"
--
--   psql "$URL" -c "\copy (
--     select id, proyecto_id, documento_id, estado, paso, intentos,
--            ultimo_intento_en
--       from ingesta.corridas
--   ) to '~/respaldos/corridas-$(date +%F).csv' csv header"
--
-- 🛑 Esos CSV salen de archivos del cliente y llevan PII: fuera del repo y con
-- permisos 600, como todo lo de `~/.config/riberalta/`.
--
-- -----------------------------------------------------------------------------
-- ⚠️ Lo que este rollback NO puede garantizar
-- -----------------------------------------------------------------------------
-- Devolver `proyecto_id` a **nulable** en `corridas` y `documentos` es
-- reversible sin pérdida. Lo que no se recupera es la certeza: mientras la
-- columna acepte nulos, una fila sin proyecto vuelve a ser invisible para la
-- frontera **sin dar error**. O sea que este rollback reabre, a propósito, el
-- defecto que la 021 cerró. Es correcto para volver a un estado conocido, y es
-- una razón más para no dejarlo aplicado.
--
-- El protocolo completo está en `rollback/PROTOCOLO.md`.
--
-- -----------------------------------------------------------------------------
-- Orden inverso al de la migración, con IF EXISTS en todo
-- -----------------------------------------------------------------------------
-- Las restricciones antes que las columnas de las que cuelgan, y la llave
-- foránea compuesta **antes** que el único al que apunta: al revés, Postgres
-- rechaza soltar el único porque la FK todavía depende de él.
-- =============================================================================

-- 4. El módulo
alter table if exists ingesta.documentos
  drop column if exists modulo;

-- 3. La cola
drop index if exists ingesta.corridas_barrido_idx;

alter table if exists ingesta.corridas
  drop column if exists paso,
  drop column if exists ultimo_intento_en,
  drop column if exists intentos;

-- 2. La columna de proyecto y su llave compuesta.
--
-- Primero la FK, luego su índice, luego el único al que apunta, y al final la
-- columna. `drop column` se llevaría la FK por delante, pero el orden explícito
-- deja el rollback legible y no depende de un efecto colateral.
alter table if exists ingesta.renglones
  drop constraint if exists renglones_corrida_proyecto_fk;

drop index if exists ingesta.renglones_corrida_proyecto_idx;

alter table if exists ingesta.corridas
  drop constraint if exists corridas_id_proyecto_uk;

alter table if exists ingesta.renglones
  drop column if exists proyecto_id;

-- 1. Los dos `proyecto_id` vuelven a aceptar nulos.
--
-- Va al final porque la llave compuesta de arriba dependía de que `corridas`
-- fuera no nula: soltarlo antes habría dejado la FK apoyada en una columna que
-- ya no lo garantiza.
alter table if exists ingesta.documentos
  alter column proyecto_id drop not null;

alter table if exists ingesta.corridas
  alter column proyecto_id drop not null;
