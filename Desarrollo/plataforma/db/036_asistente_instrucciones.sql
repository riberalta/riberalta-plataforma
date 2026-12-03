-- =============================================================================
-- 036 · Instrucciones editables del asistente, por organización
-- =============================================================================
-- Sale del task 038. Una tabla, sin tocar ninguna existente:
-- `canonico.asistente_instrucciones` — el bloque de tono/reglas de negocio
-- que un `owner`/`admin` puede agregar al asistente, por encima del bloque
-- fijo de seguridad que ya vive en `lib/asistente/agente.ts`.
--
-- **No mueve un solo peso de `canonico`.**
--
-- -----------------------------------------------------------------------------
-- Por qué append-only y no una columna con `update`
-- -----------------------------------------------------------------------------
-- Alex lo pidió el 7-sep-2026 al ver el diseño de Telegram: quiere poder
-- editar el tono del asistente y que el cliente entienda sus reglas. El
-- riesgo real —documentado en `tasks/038_prompt_editable_asistente.md` §1—
-- es que el bloque de hoy no es solo tono: ahí viven las reglas duras que
-- cerraron un hallazgo real de la Fase 1 (el modelo restando campos por su
-- cuenta cuando uno llegaba en `null`). Este task NO toca ese bloque fijo —
-- vive en código, con su propio code review, y el editable se concatena
-- siempre DESPUÉS (`lib/asistente/agente.ts`, `construirSystemPrompt()`).
--
-- Cada guardado inserta una fila nueva; nunca se actualiza ni se borra una
-- existente. "Vigente" es la fila más reciente por `organizacion_id`. Si el
-- tono editado hace que el asistente diga algo raro un día, "quién lo
-- cambió y cuándo" queda respondido sin tener que reconstruir nada — sin
-- necesitar el patrón bitemporal completo de `gastos`/`contratos_obra`
-- (esto no es un hecho financiero con correcciones que necesiten un punto
-- en el tiempo consultable; basta con "la última fila gana").
-- =============================================================================

begin;

create table canonico.asistente_instrucciones (
  id              uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null
                    references canonico.organizaciones(id) on delete cascade,
  texto           text not null,
  creado_por      uuid references canonico.usuarios(id) on delete set null,
  creado_en       timestamptz not null default now()
);

create index on canonico.asistente_instrucciones (organizacion_id, creado_en desc);

comment on table canonico.asistente_instrucciones is
  'Bloque de tono/reglas de negocio editable por owner/admin, por organización. Append-only: la fila más reciente es la vigente. Se concatena SIEMPRE después del bloque fijo de seguridad de lib/asistente/agente.ts, nunca antes ni en su lugar — task 038.';
comment on column canonico.asistente_instrucciones.creado_por is
  'Quién guardó esta versión. Nulo si el usuario se borró después — el texto de la instrucción no depende de que la fila de usuarios siga existiendo.';

-- -----------------------------------------------------------------------------
-- RLS — porque la 018 sigue sin aplicarse (mismo argumento que la 024/027/035)
-- -----------------------------------------------------------------------------
-- No es `TablaAcotable` (organización, no proyecto) — mismo trato que
-- `canonico.usuarios`/`telegram_vinculaciones`. Lectura abierta a todo el
-- tenant (transparencia: cualquiera con sesión puede ver qué instrucciones
-- tiene el asistente), inserción restringida a `owner`/`admin`. Sin
-- `update`/`delete`: la app nunca los ejecuta, y sin política quedan
-- denegados por el `force row level security` de abajo — no hace falta
-- escribir una política para una operación que no debe existir.
alter table canonico.asistente_instrucciones enable row level security;
alter table canonico.asistente_instrucciones force  row level security;

create policy asistente_instrucciones_lectura on canonico.asistente_instrucciones
  for select using (organizacion_id = canonico.org_actual());

create policy asistente_instrucciones_insercion on canonico.asistente_instrucciones
  for insert with check (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner', 'admin')
  );

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
grant select, insert on canonico.asistente_instrucciones to authenticated;
grant all             on canonico.asistente_instrucciones to service_role;

commit;
