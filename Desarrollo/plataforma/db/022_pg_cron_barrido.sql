-- =============================================================================
-- 022 · `pg_cron` + `pg_net`, y el agendado del barrido de reencolado
-- =============================================================================
-- Reservada desde el 12-ago-2026 (task 009, Fase 2) y escrita hasta el
-- 1-sep-2026 (task 022, Fase A) porque su condición de guardia lo exigía:
-- `/api/ingesta/barrido` no existía hasta ahora (`lib/ingesta/barrido.ts` +
-- `app/api/ingesta/barrido/route.ts`, task 022 A.7). Agendar antes un job cada
-- 5 minutos contra una ruta que respondía 404 habría sido 288 fallas diarias
-- en `cron.job_run_details`, sin alerta — exactamente lo que Alex puso como
-- condición no negociable de esta migración.
--
-- -----------------------------------------------------------------------------
-- 🛑 NO PROBADA — ni contra la desechable ni contra producción
-- -----------------------------------------------------------------------------
-- La sesión que la escribió no tenía Docker disponible para levantar
-- `pgvector/pgvector:pg15` y correr el protocolo completo (serie desde cero,
-- ciclo aplicar → revertir → aplicar). **No aplicar contra producción sin
-- antes correr ese ciclo.** La sintaxis de `cron.schedule()` y de
-- `vault.decrypted_secrets` está escrita contra la documentación de Supabase,
-- no verificada contra una instancia real de este proyecto.
--
-- -----------------------------------------------------------------------------
-- Las cuatro condiciones de Alex (db/NUMERACION.md), y cómo se cumplen aquí
-- -----------------------------------------------------------------------------
-- 1. "El agendado va en la migración y no en el panel" — está aquí, en SQL
--    numerado, no en una pantalla que alguien tendría que volver a pulsar
--    cada vez que la base se reconstruye desde cero.
-- 2. "El job solo reencola, nunca escribe hechos" — el `command` de abajo
--    hace un único `net.http_post` a `/api/ingesta/barrido`, que a su vez solo
--    llama a `correrBarrido()` (`lib/ingesta/barrido.ts`), que no importa
--    `insertarEn()` ni el cliente crudo para escribir renglones — solo
--    `intentos`, `ultimo_intento_en` y `estado` de `ingesta.corridas`.
-- 3. "El secreto va en `vault`, no en el SQL del job" — `cron.job` lo puede
--    leer cualquiera con acceso a la base; el `command` de abajo NUNCA
--    contiene el secreto en texto, lo lee de `vault.decrypted_secrets` en
--    cada ejecución.
-- 4. "Un job que falla se sigue disparando en silencio" — aceptado
--    explícitamente por Alex (task 009 §8): los errores caen en
--    `cron.job_run_details` sin alerta, y se revisan a mano hasta que haya
--    algo mejor. No se construye alertamiento aquí.
--
-- -----------------------------------------------------------------------------
-- 🚨 Requiere un paso manual, fuera de esta migración, y a propósito
-- -----------------------------------------------------------------------------
-- Esta migración NUNCA escribe el valor real del secreto — hacerlo sería
-- exactamente lo que la condición 3 prohíbe: un secreto en un archivo
-- versionado. Antes de que el job sirva de algo, alguien con acceso a la
-- base tiene que correr, UNA VEZ, fuera de este archivo:
--
--   select vault.create_secret(
--     '<el mismo valor de INGESTA_SECRETO_INTERNO en Vercel>',
--     'ingesta_secreto_interno'
--   );
--
-- Sin ese secreto sembrado, el job corre igual (cada 5 minutos) pero
-- `/api/ingesta/barrido` responde 401 siempre — visible en
-- `cron.job_run_details`, no en silencio total.
--
-- -----------------------------------------------------------------------------
-- Por qué las dos extensiones van con guarda
-- -----------------------------------------------------------------------------
-- Medido el 12-ago-2026 (task 009): en `pgvector/pgvector:pg15` —la imagen de
-- la base desechable— `pg_cron` NO está instalada en el sistema
-- (`pg_available_extensions` no la lista) y `create extension pg_cron` a
-- secas aborta la serie completa, tumbando el paso 3 del protocolo de
-- cambios al esquema. En producción (Supabase) las dos están disponibles y
-- sin instalar. La guarda dejar correr la serie desde cero en cualquiera de
-- los dos casos: instala si puede, avisa con `raise notice` si no.
-- =============================================================================

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  else
    raise notice 'pg_cron no está disponible en esta instancia (probablemente la desechable). El agendado de abajo se omite.';
  end if;

  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  else
    raise notice 'pg_net no está disponible en esta instancia. El agendado de abajo se omite.';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- El agendado — solo si las dos extensiones quedaron instaladas
-- -----------------------------------------------------------------------------
-- `cron.schedule(jobname, ...)` es upsert por nombre: correr esta migración
-- dos veces actualiza el mismo job en vez de duplicarlo. La URL del endpoint
-- es la de producción (`CLAUDE.md`) — si el dominio cambia, este job se
-- reagenda con una migración nueva, no se edita esta.
--
-- ⚠️ La URL va literal y no por variable de entorno: `cron.schedule()` es SQL
-- puro, sin acceso al entorno de la aplicación. Es el mismo motivo por el que
-- el secreto sí puede vivir en `vault` (Postgres lo resuelve en cada llamada)
-- pero la URL del despliegue no tiene un equivalente — no es secreta, así que
-- queda aquí, visible, y se actualiza con una migración cuando cambie.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.schedule(
      'ingesta-barrido',
      '*/5 * * * *',
      $job$
        select net.http_post(
          url := 'https://riberalta-plataforma.vercel.app/api/ingesta/barrido',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-ingesta-secreto', (
              select decrypted_secret
                from vault.decrypted_secrets
               where name = 'ingesta_secreto_interno'
               limit 1
            )
          ),
          body := '{}'::jsonb
        );
      $job$
    );
  else
    raise notice 'pg_cron/pg_net no están instaladas — el job "ingesta-barrido" no se agendó.';
  end if;
end;
$$;

-- 🐛 Corregido el 1-sep-2026, encontrado corriendo el protocolo de verdad
-- contra una desechable: un `comment on extension` sin guarda revienta
-- `extension "pg_cron" does not exist` en cualquier instancia donde la
-- extensión no se pudo instalar (la desechable, siempre). Mismo guardado que
-- el resto del archivo.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    comment on extension pg_cron is
      'Habilitada por la 022 (task 009/022) para el barrido de reencolado de la ingesta. El job "ingesta-barrido" corre cada 5 minutos y solo reencola — nunca escribe hechos financieros.';
  end if;
end;
$$;
