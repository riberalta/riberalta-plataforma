-- =============================================================================
-- 011 · Retiro del rol `inversionista` y alcance por proyecto que sí se sostiene
-- =============================================================================
-- Ejecuta la decisión de producto del task 016 (6-ago-2026): el modelo pasa de
-- cinco roles de organización más tres de proyecto a **dos roles de producto**,
-- donde la diferencia es de ALCANCE y no de capacidad:
--
--   supervisor  gente de Riberalta   todos los proyectos de la organización
--   usuario     personal operativo   solo los proyectos que se le asignen
--
-- Los dos editan. Los dos ven costos, márgenes y capital dentro de su alcance.
-- El personal es de confianza y ya alcanza esa información por otras vías;
-- esconderla en la plataforma agregaba fricción sin agregar seguridad.
--
-- Esta migración hace tres cosas, y la tercera es la que importa:
--
--   1. Retira `inversionista` del enum `canonico.rol_proyecto`, que pasa a ser
--      una marca de membresía con un solo valor.
--   2. Reescribe las funciones de alcance que comparaban contra el vocabulario
--      viejo. Sin esto quedarían literales que el enum ya no tiene, y Postgres
--      lanzaría `invalid input value for enum` DENTRO de una política de RLS.
--   3. Parte las políticas `for all` en `insert` / `update` / `delete`.
--
-- -----------------------------------------------------------------------------
-- Por qué el punto 3 no es cosmético
-- -----------------------------------------------------------------------------
-- En Postgres, `FOR ALL` cubre también `SELECT`, y varias políticas permisivas
-- sobre el mismo comando se combinan con **OR**. Como todas las políticas de
-- escritura de 008 son `for all` y ninguna es `restrictive`, cada política de
-- escritura funcionaba además como una política de lectura que **anulaba** el
-- acotamiento por proyecto de su hermana `_lectura`.
--
-- Efecto verificado: un usuario con rol de organización `editor` y acceso a un
-- solo proyecto podía leer, con una llamada directa a PostgREST usando su
-- propio token, los gastos, márgenes y la PII completa de compradores —nombre,
-- RFC, correo y teléfono— de TODOS los proyectos del tenant.
--
-- Eso no es un candado de desconfianza hacia el personal: es la separación por
-- proyecto que el propio modelo de dos roles necesita. Sin ella, el rol
-- `usuario` no existe — todo el que pueda editar algo, lee todo.
--
-- -----------------------------------------------------------------------------
-- Qué NO toca esta migración, a propósito
-- -----------------------------------------------------------------------------
-- * `canonico.inversionistas` — es la TABLA del cap table (socios, capital
--   comprometido, participación, hurdle, MOIC). Se llama igual que el rol
--   retirado y no tiene nada que ver con él. No se toca ni una columna.
-- * El enum `canonico.rol_organizacion`. Hoy `owner`/`admin` alcanzan todo el
--   tenant y `editor`/`viewer` solo lo asignado, que es exactamente el modelo
--   de dos roles. Renombrarlo a `supervisor`/`usuario` es claridad, no función,
--   y arrastra `lib/usuario.ts` y una veintena de políticas. Va en su propio
--   task para que esta migración se pueda revisar y revertir sola.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. El rol de proyecto pasa a ser marca de membresía
-- -----------------------------------------------------------------------------
-- Postgres no permite quitar un valor de un enum: se crea el tipo nuevo, se
-- migra la columna y se destruye el viejo.
--
-- Un solo valor a propósito. El rol de proyecto tenía un único trabajo —decidir
-- quién veía costos— y el task 016 lo retira. Dejar dos valores invitaría a
-- asignar el segundo creyendo que otorga algo, que es la clase de ambigüedad
-- que ya causó un bug en el task 003.
-- -----------------------------------------------------------------------------
create type canonico.rol_proyecto_v2 as enum ('miembro');

alter table canonico.proyecto_acceso
  alter column rol drop default;

alter table canonico.proyecto_acceso
  alter column rol type canonico.rol_proyecto_v2
  using 'miembro'::canonico.rol_proyecto_v2;

alter table canonico.proyecto_acceso
  alter column rol set default 'miembro';

drop type canonico.rol_proyecto;
alter type canonico.rol_proyecto_v2 rename to rol_proyecto;

comment on column canonico.proyecto_acceso.rol is
  'Marca de membresía. Un solo valor desde la 011: la fila existe o no existe. Se conserva la columna como punto de enganche para cuando vuelva la capa de inversionistas.';

comment on table canonico.proyecto_acceso is
  'Qué usuario alcanza qué proyecto. Es el único candado de alcance que queda dentro de una organización.';

-- -----------------------------------------------------------------------------
-- 2. Las funciones de alcance, sobre el vocabulario nuevo
-- -----------------------------------------------------------------------------

-- Interno = alcanza TODO el tenant sin necesidad de fila de acceso, o sea
-- `owner`/`admin`. Antes exigía `pa.rol in ('editor','viewer')`, valores que el
-- enum ya no tiene.
--
-- ⚠️ La tentación era definirlo como "tiene alguna fila de acceso". **Sería una
-- fuga, y se detectó probándola:** su único consumidor real es
-- `terceros_lectura`, que le entrega el catálogo COMPLETO de compradores del
-- tenant —nombre, RFC, correo, teléfono— a quien resulte interno. Con esa
-- definición, un `usuario` asignado a un solo proyecto leía la PII de los
-- compradores de los otros veinte, que es exactamente la fuga que esta
-- migración viene a cerrar.
--
-- Con la definición de abajo, `terceros_lectura` degrada correctamente: quien
-- no es owner/admin cae a las cláusulas `exists` que sí acotan por
-- `proyectos_visibles()`.
create or replace function canonico.es_personal_interno()
returns boolean
language sql
stable
security definer
set search_path = canonico, public
as $$
  select
    canonico.es_conexion_de_sistema()
    or canonico.rol_actual() in ('owner', 'admin');
$$;

comment on function canonico.es_personal_interno() is
  'Quien alcanza el tenant completo sin fila de acceso. Gobierna el catálogo org-wide de terceros: un usuario acotado a un proyecto NO debe leer la PII de compradores de los demás.';

-- Ver costos ya no distingue entre roles internos: si alcanzas el proyecto, ves
-- sus cifras. Se conserva la función porque `v_pyl` y `v_real_vs_presupuesto`
-- la invocan dentro de sus `case when`, y porque es el punto de enganche
-- natural para la capa de inversionistas de fase posterior.
create or replace function canonico.puede_ver_costos(p_proyecto_id uuid)
returns boolean
language sql
stable
security definer
set search_path = canonico, public
as $$
  select
    canonico.es_conexion_de_sistema()
    or p_proyecto_id in (select canonico.proyectos_visibles());
$$;

comment on function canonico.puede_ver_costos(uuid) is
  'Desde la 011 equivale a "alcanza el proyecto": el task 016 retiró la compuerta de costos entre roles internos. Las vistas la siguen invocando, así que su firma no cambia.';

-- `cerrar_version` exigía `pa.rol = 'editor'`, literal que el enum ya no tiene.
-- Ahora exige membresía en el proyecto más un rol de organización que escriba.
create or replace function canonico.cerrar_version(p_tabla text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = canonico, public
as $$
declare
  v_org        uuid;
  v_proyecto   uuid;
  v_autorizado boolean;
begin
  if p_tabla not in ('gastos','presupuesto','plan_pagos','supuestos_proyecto') then
    raise exception 'Tabla no bitemporal: %', p_tabla;
  end if;

  execute format(
    'select organizacion_id, proyecto_id from canonico.%I where id = $1', p_tabla
  ) into v_org, v_proyecto using p_id;

  -- Mismo mensaje para "no existe" y "no autorizado": distinguirlos confirmaría
  -- la existencia de un hecho de otro tenant.
  if v_org is null or v_org <> canonico.org_actual() then
    raise exception 'No autorizado';
  end if;

  select
    canonico.rol_actual() in ('owner','admin')
    or (
      canonico.rol_actual() = 'editor'
      and exists (
        select 1 from canonico.proyecto_acceso pa
        where pa.proyecto_id = v_proyecto and pa.usuario_id = auth.uid()
      )
    )
  into v_autorizado;

  if not v_autorizado then
    raise exception 'No autorizado';
  end if;

  execute format(
    'update canonico.%I set conocido_hasta = now(), cerrado_por = auth.uid()
     where id = $1 and conocido_hasta is null', p_tabla
  ) using p_id;
end $$;

revoke execute on function canonico.cerrar_version(text, uuid) from public;

-- -----------------------------------------------------------------------------
-- 3. Partir las políticas `for all`
-- -----------------------------------------------------------------------------
-- A partir de aquí, la política `_lectura` de cada tabla es la ÚNICA que
-- gobierna el `SELECT`. Las de escritura dejan de conceder lectura de más.
--
-- Detalle de Postgres que cambia la forma de escribirlas: `for insert` solo
-- admite `with check`; `for delete` solo admite `using`; `for update` admite
-- las dos y las necesita —sin `with check`, un update podría mover una fila
-- fuera del alcance del propio usuario.
-- -----------------------------------------------------------------------------

-- 3.0 · Tesorería: catálogo de organización, no de personal interno ----------
-- `cuentas` y `cuenta_alias` leían tras `es_personal_interno()`, que esta
-- migración acota a owner/admin. Sin este cambio la contadora —que es
-- `usuario`— dejaría de ver las cuentas con las que concilia los pagos.
--
-- Es información de la desarrolladora, no de terceros: banco y últimos cuatro
-- dígitos, sin CLABE ni número completo (`003_catalogos.sql:80-81`). Alcance de
-- organización, como `partidas`. La distinción que importa —el catálogo de
-- compradores— se queda en `terceros`, que sí sigue acotado por proyecto.
drop policy cuentas_lectura on canonico.cuentas;
drop policy cuenta_alias_lectura on canonico.cuenta_alias;

create policy cuentas_lectura on canonico.cuentas
  for select using (organizacion_id = canonico.org_actual());

create policy cuenta_alias_lectura on canonico.cuenta_alias
  for select using (organizacion_id = canonico.org_actual());

-- 3.1 · Catálogos de organización -------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['partidas','cuentas','cuenta_alias','terceros'] loop
    execute format('drop policy %1$s_escritura on canonico.%1$I', t);
    execute format($f$
      create policy %1$s_insercion on canonico.%1$I
        for insert with check (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        );
      create policy %1$s_actualizacion on canonico.%1$I
        for update using (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        ) with check (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        );
      create policy %1$s_borrado on canonico.%1$I
        for delete using (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

-- 3.2 · Proyectos -------------------------------------------------------------
-- La escritura conserva alcance de organización (crear un proyecto nuevo no
-- puede exigir acceso a un proyecto que todavía no existe), pero al dejar de
-- cubrir SELECT ya no revela los proyectos que el usuario no alcanza.
drop policy proyectos_escritura on canonico.proyectos;

create policy proyectos_insercion on canonico.proyectos
  for insert with check (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin')
  );

create policy proyectos_actualizacion on canonico.proyectos
  for update using (
    id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  ) with check (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin','editor')
  );

create policy proyectos_borrado on canonico.proyectos
  for delete using (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin')
  );

-- 3.3 · Datos por proyecto ----------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'unidades','unidades_venta','avance_obra','licencias','supuestos_proyecto',
    'gastos','presupuesto','comisiones','movimientos_capital',
    'traspasos_internos','prestamos','prestamo_movimientos','inversionistas',
    'plan_pagos','pagos_recibidos'
  ] loop
    execute format('drop policy %1$s_escritura on canonico.%1$I', t);
    execute format($f$
      create policy %1$s_insercion on canonico.%1$I
        for insert with check (
          proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        );
      create policy %1$s_actualizacion on canonico.%1$I
        for update using (
          proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        ) with check (
          proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        );
      create policy %1$s_borrado on canonico.%1$I
        for delete using (
          proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

-- 3.4 · unidad_venta_componente ----------------------------------------------
drop policy componente_escritura on canonico.unidad_venta_componente;

create policy componente_insercion on canonico.unidad_venta_componente
  for insert with check (
    canonico.rol_actual() in ('owner','admin','editor')
    and unidad_venta_id in (
      select id from canonico.unidades_venta
      where proyecto_id in (select canonico.proyectos_visibles())
    )
  );

create policy componente_actualizacion on canonico.unidad_venta_componente
  for update using (
    canonico.rol_actual() in ('owner','admin','editor')
    and unidad_venta_id in (
      select id from canonico.unidades_venta
      where proyecto_id in (select canonico.proyectos_visibles())
    )
  ) with check (
    canonico.rol_actual() in ('owner','admin','editor')
    and unidad_venta_id in (
      select id from canonico.unidades_venta
      where proyecto_id in (select canonico.proyectos_visibles())
    )
  );

create policy componente_borrado on canonico.unidad_venta_componente
  for delete using (
    canonico.rol_actual() in ('owner','admin','editor')
    and unidad_venta_id in (
      select id from canonico.unidades_venta
      where proyecto_id in (select canonico.proyectos_visibles())
    )
  );

-- 3.5 · Usuarios y accesos ----------------------------------------------------
-- `usuarios_admin` conserva su `with check`: sin él, Postgres reutiliza el
-- `using`, que solo valida el rol de quien escribe y no el valor escrito, y un
-- admin podría auto-promoverse a owner.
drop policy usuarios_admin on canonico.usuarios;

create policy usuarios_insercion on canonico.usuarios
  for insert with check (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin')
    and (rol <> 'owner' or canonico.rol_actual() = 'owner')
  );

create policy usuarios_actualizacion on canonico.usuarios
  for update using (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin')
  ) with check (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin')
    and (rol <> 'owner' or canonico.rol_actual() = 'owner')
  );

create policy usuarios_borrado on canonico.usuarios
  for delete using (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin')
  );

drop policy acceso_admin on canonico.proyecto_acceso;

do $$
declare
  v_cond text := $c$
    canonico.rol_actual() in ('owner','admin')
    and exists (
      select 1 from canonico.usuarios u
      where u.id = canonico.proyecto_acceso.usuario_id
        and u.organizacion_id = canonico.org_actual()
    )
    and exists (
      select 1 from canonico.proyectos p
      where p.id = canonico.proyecto_acceso.proyecto_id
        and p.organizacion_id = canonico.org_actual()
    )
  $c$;
begin
  execute format('create policy acceso_insercion on canonico.proyecto_acceso for insert with check (%s)', v_cond);
  execute format('create policy acceso_actualizacion on canonico.proyecto_acceso for update using (%s) with check (%s)', v_cond, v_cond);
  execute format('create policy acceso_borrado on canonico.proyecto_acceso for delete using (%s)', v_cond);
end $$;

-- 3.6 · Ingesta ---------------------------------------------------------------
-- Aquí el arreglo es doble. La política `_todo` era `for all` y, al no existir
-- ninguna `_lectura`, ERA la política de lectura — y no estaba acotada por
-- proyecto pese a que `documentos` y `corridas` sí tienen `proyecto_id`.
--
-- Bajo el modelo nuevo los dos roles cargan y revisan: la carga es el trabajo
-- diario de la contadora, que es `usuario`. Lo que se acota es de qué proyectos
-- son los documentos y las corridas que alcanza.
--
-- `perfiles_mapeo` y `reglas_ruteo` se quedan con alcance de organización: son
-- catálogos compartidos entre proyectos, no hechos de un proyecto.
do $$
declare t text;
begin
  foreach t in array array['documentos','perfiles_mapeo','reglas_ruteo','corridas','renglones'] loop
    execute format('drop policy %1$s_todo on ingesta.%1$I', t);
  end loop;

  -- Con proyecto_id propio.
  foreach t in array array['documentos','corridas'] loop
    execute format($f$
      create policy %1$s_lectura on ingesta.%1$I
        for select using (
          organizacion_id = canonico.org_actual()
          and proyecto_id in (select canonico.proyectos_visibles())
        );
      create policy %1$s_insercion on ingesta.%1$I
        for insert with check (
          organizacion_id = canonico.org_actual()
          and proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        );
      create policy %1$s_actualizacion on ingesta.%1$I
        for update using (
          organizacion_id = canonico.org_actual()
          and proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        ) with check (
          organizacion_id = canonico.org_actual()
          and proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        );
      create policy %1$s_borrado on ingesta.%1$I
        for delete using (
          organizacion_id = canonico.org_actual()
          and proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

-- `renglones` hereda el alcance de su corrida.
create policy renglones_lectura on ingesta.renglones
  for select using (
    organizacion_id = canonico.org_actual()
    and corrida_id in (
      select c.id from ingesta.corridas c
      where c.proyecto_id in (select canonico.proyectos_visibles())
    )
  );

do $$
declare
  v_cond text := $c$
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin','editor')
    and corrida_id in (
      select c.id from ingesta.corridas c
      where c.proyecto_id in (select canonico.proyectos_visibles())
    )
  $c$;
begin
  execute format('create policy renglones_insercion on ingesta.renglones for insert with check (%s)', v_cond);
  execute format('create policy renglones_actualizacion on ingesta.renglones for update using (%s) with check (%s)', v_cond, v_cond);
  execute format('create policy renglones_borrado on ingesta.renglones for delete using (%s)', v_cond);
end $$;

-- Catálogos de ingesta: alcance de organización.
do $$
declare t text;
begin
  foreach t in array array['perfiles_mapeo','reglas_ruteo'] loop
    execute format($f$
      create policy %1$s_lectura on ingesta.%1$I
        for select using (organizacion_id = canonico.org_actual());
      create policy %1$s_insercion on ingesta.%1$I
        for insert with check (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        );
      create policy %1$s_actualizacion on ingesta.%1$I
        for update using (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        ) with check (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        );
      create policy %1$s_borrado on ingesta.%1$I
        for delete using (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

commit;
