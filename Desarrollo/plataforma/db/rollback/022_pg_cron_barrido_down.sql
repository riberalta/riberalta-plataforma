-- =============================================================================
-- Rollback de 022 · Desagenda el barrido. NO desinstala las extensiones.
-- =============================================================================
-- 🚨 **Orden obligatorio: desagendar el job ANTES de soltar las extensiones**
-- (task 009 §8: "el rollback de la 022 desagenda el job antes de soltar las
-- extensiones, o queda un job huérfano apuntando a un endpoint muerto"). Este
-- rollback desagenda y se detiene ahí — no suelta `pg_cron` ni `pg_net`.
--
-- Por qué no las suelta: son extensiones de la INSTANCIA, no de este proyecto
-- en particular. Soltarlas revertiría cualquier otro job que alguien haya
-- agendado por fuera de esta migración, y esta migración no tiene forma de
-- saber si existe uno. Si de verdad hace falta desinstalarlas, es una
-- decisión de operador, a mano, después de confirmar que nada más las usa —
-- no algo que un rollback automático deba decidir por su cuenta.
--
-- El secreto en `vault.decrypted_secrets` ('ingesta_secreto_interno') tampoco
-- se borra aquí: es el mismo argumento — un rollback de esquema no es el
-- lugar para decidir si un secreto sigue haciendo falta.
-- =============================================================================

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('ingesta-barrido');
  end if;
exception
  when others then
    -- `cron.unschedule` lanza si el job no existe (p.ej. porque nunca se pudo
    -- agendar en una desechable sin pg_net). No es un error de este rollback.
    raise notice 'No se pudo desagendar "ingesta-barrido" (puede que nunca se haya agendado): %', sqlerrm;
end;
$$;
