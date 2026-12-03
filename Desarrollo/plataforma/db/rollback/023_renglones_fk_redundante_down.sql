-- =============================================================================
-- Rollback de 023 · Devuelve la llave foránea simple de `renglones`
-- =============================================================================
-- **No pierde datos.** Restituye `renglones_corrida_id_fkey` tal como la creó la
-- 005, con su `on delete cascade`.
--
-- ⚠️ Lo que sí devuelve es el defecto: con las dos llaves puestas,
-- `npm run db:pull` vuelve a generar un `lib/db/relations.ts` que **no
-- compila** (TS1117, dos propiedades con el mismo nombre). Si se revierte esto,
-- hay que saber que el espejo introspectado queda roto hasta que se vuelva a
-- aplicar.
--
-- El orden importa poco aquí —solo se agrega una restricción— pero se deja
-- `if exists` en el drop previo por si el rollback se corre dos veces.
-- =============================================================================

alter table if exists ingesta.renglones
  drop constraint if exists renglones_corrida_id_fkey;

alter table ingesta.renglones
  add constraint renglones_corrida_id_fkey
  foreign key (corrida_id) references ingesta.corridas (id)
  on delete cascade;
