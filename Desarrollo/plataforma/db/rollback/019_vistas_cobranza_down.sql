-- =============================================================================
-- Rollback de la 019 · las dos vistas de cobranza
-- =============================================================================
-- Inverso exacto: la 019 solo CREA dos vistas, así que revertirla es soltarlas.
-- No hay datos que restituir —no movió ninguno— ni columnas que devolver a su
-- forma anterior: `v_unidades`, de la que cuelga `v_cobranza_unidad`, no se
-- tocó.
--
-- `if exists` en las dos para que el rollback sea idempotente y se pueda correr
-- sobre una base donde la 019 nunca se aplicó, que es el caso de quien está
-- deshaciendo a medias.
--
-- ⚠️ Sin `cascade`, y a propósito: si algún día cuelga algo de estas vistas,
-- este `drop` tiene que **fallar** y no arrastrarse a lo que sea que se haya
-- construido encima. Un rollback que borra de más es peor que uno que no corre.
-- =============================================================================

begin;

drop view if exists lectura.v_cobranza_unidad;
drop view if exists lectura.v_cobranza_mensual;

commit;
