-- =============================================================================
-- Rollback de 011 · Devuelve el enum de tres valores y las políticas `for all`
-- =============================================================================
-- Reconstruye el estado que dejó `008_rls.sql`.
--
-- ⚠️ Una advertencia que no es formalismo: **este rollback reabre la fuga**.
-- Las políticas `for all` cubren también `SELECT` y se combinan con OR, así que
-- al restaurarlas un usuario con rol de organización `editor` vuelve a leer los
-- costos y la PII de compradores de todos los proyectos del tenant. Solo
-- ejecútalo si hay que revertir la 011 por otra razón, y sabiendo lo que
-- reabre.
--
-- ⚠️ El rol de proyecto **no se puede restaurar**: la 011 colapsó todos los
-- valores a `miembro` y la información de cuál era cada quien se perdió. Este
-- rollback devuelve el enum de tres valores y deja todas las filas en `editor`,
-- que es el valor que otorga más capacidad. Si alguna fila tenía que ser
-- `viewer` o `inversionista`, hay que reasignarla a mano.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. El enum de tres valores — PRIMERO, y el orden importa
-- -----------------------------------------------------------------------------
-- Tiene que ir antes que las funciones. Postgres valida el cuerpo de una
-- función al crearla (`check_function_bodies`, activo por defecto), así que
-- `pa.rol in ('editor','viewer')` no compila mientras el enum solo tenga
-- `miembro`. Restaurar las funciones primero falla con
-- `invalid input value for enum rol_proyecto: "editor"`.
--
-- Ver la advertencia del encabezado: la asignación original de roles se perdió
-- en la 011 y todas las filas quedan en `editor`.
-- -----------------------------------------------------------------------------
create type canonico.rol_proyecto_v1 as enum ('editor', 'viewer', 'inversionista');

alter table canonico.proyecto_acceso
  alter column rol drop default;

alter table canonico.proyecto_acceso
  alter column rol type canonico.rol_proyecto_v1
  using 'editor'::canonico.rol_proyecto_v1;

alter table canonico.proyecto_acceso
  alter column rol set default 'viewer';

drop type canonico.rol_proyecto;
alter type canonico.rol_proyecto_v1 rename to rol_proyecto;

-- -----------------------------------------------------------------------------
-- 1. Deshacer las políticas partidas
-- -----------------------------------------------------------------------------

-- 1.1 · Catálogos de organización
do $$
declare t text;
begin
  foreach t in array array['partidas','cuentas','cuenta_alias','terceros'] loop
    execute format('drop policy if exists %1$s_insercion on canonico.%1$I', t);
    execute format('drop policy if exists %1$s_actualizacion on canonico.%1$I', t);
    execute format('drop policy if exists %1$s_borrado on canonico.%1$I', t);
    execute format($f$
      create policy %1$s_escritura on canonico.%1$I
        for all using (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

-- 1.1b · Tesorería: vuelve a leer tras `es_personal_interno()`
drop policy if exists cuentas_lectura on canonico.cuentas;
drop policy if exists cuenta_alias_lectura on canonico.cuenta_alias;

create policy cuentas_lectura on canonico.cuentas
  for select using (
    organizacion_id = canonico.org_actual()
    and canonico.es_personal_interno()
  );

create policy cuenta_alias_lectura on canonico.cuenta_alias
  for select using (
    organizacion_id = canonico.org_actual()
    and canonico.es_personal_interno()
  );

-- 1.2 · Proyectos
drop policy if exists proyectos_insercion on canonico.proyectos;
drop policy if exists proyectos_actualizacion on canonico.proyectos;
drop policy if exists proyectos_borrado on canonico.proyectos;

create policy proyectos_escritura on canonico.proyectos
  for all using (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin','editor')
  );

-- 1.3 · Datos por proyecto
do $$
declare t text;
begin
  foreach t in array array[
    'unidades','unidades_venta','avance_obra','licencias','supuestos_proyecto',
    'gastos','presupuesto','comisiones','movimientos_capital',
    'traspasos_internos','prestamos','prestamo_movimientos','inversionistas',
    'plan_pagos','pagos_recibidos'
  ] loop
    execute format('drop policy if exists %1$s_insercion on canonico.%1$I', t);
    execute format('drop policy if exists %1$s_actualizacion on canonico.%1$I', t);
    execute format('drop policy if exists %1$s_borrado on canonico.%1$I', t);
    execute format($f$
      create policy %1$s_escritura on canonico.%1$I
        for all using (
          proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

-- 1.4 · unidad_venta_componente
drop policy if exists componente_insercion on canonico.unidad_venta_componente;
drop policy if exists componente_actualizacion on canonico.unidad_venta_componente;
drop policy if exists componente_borrado on canonico.unidad_venta_componente;

create policy componente_escritura on canonico.unidad_venta_componente
  for all using (
    canonico.rol_actual() in ('owner','admin','editor')
    and unidad_venta_id in (
      select id from canonico.unidades_venta
      where proyecto_id in (select canonico.proyectos_visibles())
    )
  );

-- 1.5 · Usuarios y accesos
drop policy if exists usuarios_insercion on canonico.usuarios;
drop policy if exists usuarios_actualizacion on canonico.usuarios;
drop policy if exists usuarios_borrado on canonico.usuarios;

create policy usuarios_admin on canonico.usuarios
  for all using (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin')
  )
  with check (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin')
    and (rol <> 'owner' or canonico.rol_actual() = 'owner')
  );

drop policy if exists acceso_insercion on canonico.proyecto_acceso;
drop policy if exists acceso_actualizacion on canonico.proyecto_acceso;
drop policy if exists acceso_borrado on canonico.proyecto_acceso;

create policy acceso_admin on canonico.proyecto_acceso
  for all using (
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
  );

-- 1.6 · Ingesta
do $$
declare t text;
begin
  foreach t in array array['documentos','perfiles_mapeo','reglas_ruteo','corridas','renglones'] loop
    execute format('drop policy if exists %1$s_lectura on ingesta.%1$I', t);
    execute format('drop policy if exists %1$s_insercion on ingesta.%1$I', t);
    execute format('drop policy if exists %1$s_actualizacion on ingesta.%1$I', t);
    execute format('drop policy if exists %1$s_borrado on ingesta.%1$I', t);
    execute format($f$
      create policy %1$s_todo on ingesta.%1$I
        for all using (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Las funciones de alcance, como las dejó 008
-- -----------------------------------------------------------------------------
create or replace function canonico.es_personal_interno()
returns boolean
language sql
stable
security definer
set search_path = canonico, public
as $$
  select
    canonico.es_conexion_de_sistema()
    or canonico.rol_actual() in ('owner', 'admin')
    or exists (
      select 1 from canonico.proyecto_acceso pa
      where pa.usuario_id = auth.uid()
        and pa.rol in ('editor', 'viewer')
    );
$$;

create or replace function canonico.puede_ver_costos(p_proyecto_id uuid)
returns boolean
language sql
stable
security definer
set search_path = canonico, public
as $$
  select
    canonico.es_conexion_de_sistema()
    or canonico.rol_actual() in ('owner', 'admin')
    or exists (
      select 1 from canonico.proyecto_acceso pa
      where pa.proyecto_id = p_proyecto_id
        and pa.usuario_id  = auth.uid()
        and pa.rol in ('editor', 'viewer')
    );
$$;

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

  if v_org is null or v_org <> canonico.org_actual() then
    raise exception 'No autorizado';
  end if;

  select
    canonico.rol_actual() in ('owner','admin')
    or exists (
      select 1 from canonico.proyecto_acceso pa
      where pa.proyecto_id = v_proyecto
        and pa.usuario_id = auth.uid()
        and pa.rol = 'editor'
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

commit;
