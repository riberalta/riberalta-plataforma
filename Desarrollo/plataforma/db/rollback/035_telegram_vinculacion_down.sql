-- =============================================================================
-- Rollback de 035 · Retira la vinculación de Telegram y su bitácora
-- =============================================================================
-- 🚨 **PIERDE DATOS que no vienen de ningún archivo ni se pueden reconstruir
-- con el ETL:** qué chat de Telegram es qué usuario, y el historial de qué se
-- preguntó desde ahí. Si ya hay usuarios vinculados en producción, exporta
-- antes de correr esto:
--
--   psql "$URL" -c "\copy (
--     select id, usuario_id, chat_id, proyecto_activo_id, vinculado_en, creado_en
--       from canonico.telegram_vinculaciones
--   ) to '~/respaldos/telegram_vinculaciones-\$(date +%F).csv' csv header"
--
--   psql "$URL" -c "\copy (
--     select id, vinculacion_id, proyecto_id, herramientas, pregunta, creado_en
--       from canonico.telegram_consultas
--   ) to '~/respaldos/telegram_consultas-\$(date +%F).csv' csv header"
--
-- 🛑 El segundo archivo lleva el texto de preguntas de usuarios reales. Fuera
-- del repo, permisos 600. Regla 7 del proyecto.
--
-- Lo que este rollback SÍ garantiza: no toca `canonico.usuarios` ni
-- `canonico.proyectos`, y no mueve un peso de la capa financiera. La
-- compuerta de validación tiene que dar idéntica después de revertir.
--
-- Orden inverso al de la migración: bitácora antes que vinculación (la FK
-- de `telegram_consultas.vinculacion_id` apunta ahí), políticas antes que
-- las tablas que gobiernan.
-- =============================================================================

begin;

-- 4/3. Políticas — explícitas por la misma razón que en la 024: que revertir
-- deje el mismo inventario de `pg_policies` que había antes.
drop policy if exists telegram_consultas_propia     on canonico.telegram_consultas;
drop policy if exists telegram_vinculaciones_propia on canonico.telegram_vinculaciones;

-- 2. La bitácora, primero por la FK que depende de la vinculación.
drop table if exists canonico.telegram_consultas;

-- 1. La vinculación.
drop table if exists canonico.telegram_vinculaciones;

commit;
