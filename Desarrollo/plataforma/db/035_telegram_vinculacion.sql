-- =============================================================================
-- 035 · Vinculación de Telegram y bitácora de consultas del asistente
-- =============================================================================
-- Sale del task 037. Dos tablas, sin tocar ninguna existente: `canonico.
-- telegram_vinculaciones` (identidad: qué chat de Telegram es qué usuario, y
-- a qué proyecto está apuntando ahora mismo) y `canonico.telegram_consultas`
-- (bitácora de qué se preguntó, desde qué chat).
--
-- **No mueve un solo peso de `canonico`.** Igual que la 024: la compuerta de
-- validación tiene que dar idéntica antes y después.
--
-- -----------------------------------------------------------------------------
-- Por qué existen — la Decisión 2 de `capa_de_inteligencia.md`, no una idea
-- nueva de este task
-- -----------------------------------------------------------------------------
-- El diseño de arquitectura del 13-ago-2026 ya puso cuatro condiciones para
-- que el asistente exista en Telegram sin ampliar el riesgo de fuga: (1)
-- vinculación por token de un solo uso desde una sesión web ya iniciada, (2)
-- el bot corre con el `Alcance` del usuario vinculado — nunca un rol
-- "bot"/llave de servicio, (3) solo chats privados, y (4) revocable y con
-- registro de qué se consultó desde qué chat. `telegram_vinculaciones`
-- resuelve (1)/(2)/(3); `telegram_consultas` resuelve (4).
--
-- 🚨 **`canonico.rol_organizacion` ya tenía un valor `'agente'`** ("identidad
-- no-humana: bot de Telegram, asistente" — `002_tenancy.sql`), escrito ANTES
-- de esa decisión de arquitectura. Esta migración **no lo usa** — el bot
-- resuelve al usuario humano vinculado con su rol real, nunca a una
-- identidad "agente" separada. Ese valor de enum queda huérfano; no se
-- retira aquí (task 037 §0 tiene el detalle de por qué).
--
-- -----------------------------------------------------------------------------
-- `proyecto_activo_id`: por qué vive en la vinculación y no en cada mensaje
-- -----------------------------------------------------------------------------
-- El catálogo de herramientas del asistente (`lib/asistente/herramientas.ts`)
-- cierra sobre un `proyectoId` fijo por diseño — el modelo nunca decide de
-- qué proyecto está preguntando. En la web ese `proyectoId` sale de la ruta;
-- un chat de Telegram no tiene ruta, así que necesita algo persistente que
-- cumpla el mismo papel. `proyecto_activo_id` es ese equivalente: se fija al
-- vincular (o al re-vincular desde otro proyecto) y no lo elige el modelo.
-- Detalle completo en `tasks/037_asistente_telegram.md` §1.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. `canonico.telegram_vinculaciones` — un usuario, un chat, un proyecto activo
-- -----------------------------------------------------------------------------
-- `unique(usuario_id)`: un usuario tiene como máximo una vinculación. Cambiar
-- de proyecto activo es un `update` de esta fila, nunca una fila nueva —así
-- "vincular otra vez desde otro proyecto" no acumula chats huérfanos.
--
-- `chat_id` y `token` son nulos en algún momento de la vida de la fila (antes
-- de vincular no hay `chat_id`; después de vincular no queda `token`), así
-- que ninguno de los dos puede ser la llave primaria — de ahí el `id` propio.
create table canonico.telegram_vinculaciones (
  id                  uuid primary key default gen_random_uuid(),
  usuario_id          uuid not null unique
                        references canonico.usuarios(id) on delete cascade,
  chat_id             bigint unique,          -- null hasta completar /start
  proyecto_activo_id  uuid
                        references canonico.proyectos(id) on delete set null,
  token               text unique,            -- null una vez vinculado
  token_expira_en     timestamptz,
  vinculado_en        timestamptz,
  creado_en           timestamptz not null default now()
);

create index on canonico.telegram_vinculaciones (proyecto_activo_id);

comment on table canonico.telegram_vinculaciones is
  'Identidad Telegram↔usuario y a qué proyecto apunta el chat ahora mismo. El bot nunca decide el proyecto (mismo principio que el catálogo de herramientas): lo fija esta fila, no el modelo.';
comment on column canonico.telegram_vinculaciones.token is
  'Token de un solo uso para /start, emitido desde una sesión web ya iniciada — Decisión 2 de capa_de_inteligencia.md. Nunca se acepta identidad declarada en el chat.';
comment on column canonico.telegram_vinculaciones.proyecto_activo_id is
  'El proyecto que responde el bot ahora mismo. Se fija al vincular o al reactivar desde la página de otro proyecto — nunca lo elige el modelo. Nulo si el usuario no alcanza ningún proyecto al vincular.';

-- -----------------------------------------------------------------------------
-- 2. `canonico.telegram_consultas` — qué se preguntó, desde qué chat
-- -----------------------------------------------------------------------------
-- 🚨 **No guarda la respuesta del modelo, a propósito.** Guardarla completa
-- duplicaría el activo sensible (las cifras) en una tabla que no pasa por
-- las seis puertas de `lib/db/alcance.ts` — sería la primera tabla del
-- proyecto con datos financieros citables fuera de esa frontera. Las
-- `herramientas` invocadas ya dicen QUÉ se consultó, que es lo que exige la
-- Decisión 2; ver `tasks/037_asistente_telegram.md` §4.
create table canonico.telegram_consultas (
  id              uuid primary key default gen_random_uuid(),
  vinculacion_id  uuid not null
                    references canonico.telegram_vinculaciones(id) on delete cascade,
  proyecto_id     uuid not null
                    references canonico.proyectos(id) on delete cascade,
  herramientas    text[] not null default '{}',
  pregunta        text not null,
  creado_en       timestamptz not null default now()
);

create index on canonico.telegram_consultas (vinculacion_id, creado_en desc);
create index on canonico.telegram_consultas (proyecto_id);

comment on table canonico.telegram_consultas is
  'Bitácora de qué se preguntó por Telegram y desde qué chat — Decisión 2 de capa_de_inteligencia.md ("se registra qué se consultó"). No lleva la respuesta del modelo, ver el comentario de arriba.';

-- -----------------------------------------------------------------------------
-- 3. RLS — porque la 018 sigue sin aplicarse
-- -----------------------------------------------------------------------------
-- Mismo argumento que la 024/027: mientras `canonico` siga con `force row
-- level security` en sus tablas (018 escrita, NO aplicada — `NUMERACION.md`),
-- una tabla nueva sin política queda incoherente con las otras 32.
--
-- 🚨 **Esto es higiene de esquema, no la frontera real.** La aplicación
-- conecta como `postgres`, que tiene `rolbypassrls = true`: estas políticas
-- no filtran una sola fila de lo que ve el webhook o los Server Actions. La
-- frontera de verdad está en `lib/db/alcance.ts` y en que el webhook siempre
-- resuelve `usuario_id` desde `chat_id` antes de tocar cualquier dato (task
-- 037 §5).
alter table canonico.telegram_vinculaciones enable row level security;
alter table canonico.telegram_vinculaciones force  row level security;

alter table canonico.telegram_consultas enable row level security;
alter table canonico.telegram_consultas force  row level security;

-- Un usuario administra únicamente su propia vinculación. No hace falta una
-- política de admin como `usuarios_admin` (008): nadie más tiene por qué leer
-- o tocar el chat de Telegram de otra persona, ni siquiera el owner del
-- tenant — es una credencial personal, no un dato de negocio.
create policy telegram_vinculaciones_propia on canonico.telegram_vinculaciones
  for all using (usuario_id = auth.uid())
  with check (usuario_id = auth.uid());

-- Mismo criterio para la bitácora: cada quien lee sus propias consultas.
-- Solo lectura — la única escritura legítima es el webhook, que pasa por
-- `postgres` y no por esta política.
create policy telegram_consultas_propia on canonico.telegram_consultas
  for select using (
    exists (
      select 1 from canonico.telegram_vinculaciones v
      where v.id = telegram_consultas.vinculacion_id
        and v.usuario_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 4. Privilegios
-- -----------------------------------------------------------------------------
grant select, insert, update, delete on canonico.telegram_vinculaciones to authenticated;
grant select                         on canonico.telegram_consultas     to authenticated;
grant all on canonico.telegram_vinculaciones to service_role;
grant all on canonico.telegram_consultas     to service_role;

commit;
