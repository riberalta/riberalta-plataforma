-- =============================================================================
-- 023 · Quita la llave foránea de `renglones` que la 021 volvió redundante
-- =============================================================================
-- Sale del task 009, Fase 1, y **es consecuencia directa de la 021**. Va en un
-- archivo aparte y no editando aquélla porque la 021 ya está aplicada, y en este
-- repo una migración aplicada no se toca (`CLAUDE.md`, protocolo de cambios al
-- esquema, paso 1). La historia queda un poco más larga y del todo verdadera.
--
-- -----------------------------------------------------------------------------
-- Qué pasó
-- -----------------------------------------------------------------------------
-- `ingesta.renglones` quedó con **dos** llaves foráneas contra `ingesta.corridas`:
--
--   renglones_corrida_id_fkey        (corrida_id) -> corridas (id)          005
--   renglones_corrida_proyecto_fk    (corrida_id, proyecto_id)
--                                      -> corridas (id, proyecto_id)        021
--
-- La segunda **subsume a la primera**: si `(corrida_id, proyecto_id)` tiene que
-- existir en `corridas`, entonces `corrida_id` existe en `corridas`. Las dos
-- borran en cascada, así que tampoco cambia qué pasa al borrar una corrida.
--
-- -----------------------------------------------------------------------------
-- 🚨 Y no es solo limpieza: la redundancia rompe `npm run db:pull`
-- -----------------------------------------------------------------------------
-- `drizzle-kit pull` representa una FK compuesta quedándose **solo con su
-- primera columna**. Con las dos llaves emite dos relaciones idénticas, con el
-- mismo nombre de propiedad y el mismo `relationName`, y `lib/db/relations.ts`
-- deja de compilar:
--
--   relations.ts(10,2): error TS1117: An object literal cannot have multiple
--                       properties with the same name.
--
-- O sea que la redundancia no era inofensiva: **rompía el espejo introspectado**,
-- que es el único mecanismo por el que este proyecto refleja el esquema en
-- TypeScript. Se arregla en la base y no parchando `normalizar-pull.mjs`, porque
-- lo que sobra es la llave, no la herramienta.
--
-- Se conserva la COMPUESTA, no la simple: es la que impide que un renglón
-- declare un proyecto distinto al de su corrida, y ese es el modo de falla que
-- importa. Ver la nota de la 021 en `NUMERACION.md`.
-- =============================================================================

alter table ingesta.renglones
  drop constraint renglones_corrida_id_fkey;

comment on constraint renglones_corrida_proyecto_fk on ingesta.renglones is
  'La ÚNICA llave contra corridas desde la 023. Además de garantizar que la corrida existe —lo que hacía la simple del 005— impide que el renglón declare un proyecto distinto al de su corrida.';
