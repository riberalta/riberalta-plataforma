-- =============================================================================
-- 008 · Row Level Security
-- =============================================================================
-- Tres niveles de aislamiento:
--   1. Organización — ningún renglón cruza tenants. Nunca.
--   2. Proyecto — dentro del tenant, se ve lo que proyecto_acceso autoriza
--      (salvo owner/admin, que ven todo su tenant).
--   3. Sensibilidad — el rol `inversionista` ve avance, inventario y ventas;
--      no ve egresos, presupuesto, comisiones, capital ni márgenes.
--
-- El nivel 3 es lo que hace seguro exponer un asistente conversacional a un
-- inversionista externo: la restricción vive en la base, no en el prompt. Un
-- modelo de lenguaje no puede filtrar lo que su conexión no puede leer.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Funciones de alcance
-- -----------------------------------------------------------------------------
-- Viven aquí y no en 002 porque consultan canonico.proyectos, que se crea en
-- 004, y Postgres valida el cuerpo de una función SQL al momento de crearla.
-- -----------------------------------------------------------------------------

-- Proyectos visibles para el usuario en sesión.
create or replace function canonico.proyectos_visibles()
returns setof uuid
language sql
stable
security definer
set search_path = canonico, public
as $$
  select p.id
  from canonico.proyectos p
  where p.organizacion_id = canonico.org_actual()
    and (
      canonico.rol_actual() in ('owner', 'admin')
      or exists (
        select 1 from canonico.proyecto_acceso pa
        where pa.proyecto_id = p.id and pa.usuario_id = auth.uid()
      )
    );
$$;

-- ¿El usuario puede ver información de costos de este proyecto?
-- El rol inversionista no. Es el guardrail que separa el agente interno del
-- agente de cara al inversionista.
-- ¿Es esta una conexión de sistema y no la de un usuario?
--
-- La carga histórica y el trabajo programado corren con service_role o
-- superusuario, sin JWT. Para ellas `auth.uid()` es null. Sin esta distinción,
-- las columnas de costo de las vistas se anularían para una conexión que de
-- todas formas evita RLS y ya puede leer las tablas base: se rompería la
-- validación y los reportes de sistema sin ganar un gramo de seguridad.
--
-- No es un portillo: exige simultáneamente que no haya sesión de usuario Y que
-- el rol de Postgres sea privilegiado. Un usuario autenticado nunca cumple lo
-- primero.
create or replace function canonico.es_conexion_de_sistema()
returns boolean
language sql
stable
as $$
  select auth.uid() is null
     and (
       coalesce(current_setting('is_superuser', true), 'off') = 'on'
       or (
         to_regrole('service_role') is not null
         and pg_has_role(current_user, 'service_role', 'member')
       )
     );
$$;

-- ¿Es personal de la desarrolladora, o es un tercero externo?
--
-- Distinción que no se puede hacer solo con el rol de organización: un
-- inversionista externo se da de alta con rol de organización `viewer` y se le
-- acota con `proyecto_acceso.rol = 'inversionista'`. Mirar únicamente
-- `rol_actual()` lo confundiría con un empleado y le abriría los catálogos
-- completos del tenant — incluida la PII de compradores de proyectos en los que
-- no invirtió.
--
-- Es interno quien administra la organización, o quien tiene acceso de editor o
-- viewer a por lo menos un proyecto.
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

-- -----------------------------------------------------------------------------
-- Activar RLS en todo
-- -----------------------------------------------------------------------------
do $$
declare t record;
begin
  for t in
    select schemaname, tablename
    from pg_tables
    where schemaname in ('canonico', 'ingesta')
  loop
    execute format('alter table %I.%I enable row level security', t.schemaname, t.tablename);
    execute format('alter table %I.%I force row level security', t.schemaname, t.tablename);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Organizaciones y usuarios
-- -----------------------------------------------------------------------------
create policy org_propia on canonico.organizaciones
  for select using (id = canonico.org_actual());

create policy org_admin on canonico.organizaciones
  for update using (id = canonico.org_actual() and canonico.rol_actual() = 'owner');

create policy usuarios_mismo_tenant on canonico.usuarios
  for select using (organizacion_id = canonico.org_actual());

-- El WITH CHECK no es redundante: sin él, Postgres reutiliza el USING, que solo
-- valida el rol de QUIEN escribe, nunca el valor que se está escribiendo. Un
-- admin podría entonces hacer `update usuarios set rol='owner' where id=auth.uid()`
-- y saltarse el techo de su propio rol. Solo un owner reparte owner.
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

create policy acceso_visible on canonico.proyecto_acceso
  for select using (
    usuario_id = auth.uid()
    or exists (
      select 1 from canonico.usuarios u
      where u.id = canonico.proyecto_acceso.usuario_id
        and u.organizacion_id = canonico.org_actual()
        and canonico.rol_actual() in ('owner','admin')
    )
  );

-- Sin el alcance de organización, esta política solo valida el ROL del actor y
-- no a qué tenant pertenece la fila. Un admin de la organización A podría hacer
-- `delete from proyecto_acceso` y borrar el RBAC de TODAS las desarrolladoras
-- de la plataforma. Ambos extremos —el usuario y el proyecto— tienen que ser
-- del tenant actual.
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

-- -----------------------------------------------------------------------------
-- Catálogos: alcance de organización
-- -----------------------------------------------------------------------------
-- El alcance de organización NO basta en los catálogos. Los roles internos
-- (owner/admin/editor/viewer) sí ven todo su tenant por definición, pero el rol
-- `inversionista` está acotado a un proyecto: darle un catálogo org-wide le
-- entrega datos de proyectos en los que no invirtió.
do $$
declare t text;
begin
  -- `partidas` es el catálogo contable (nombres de conceptos de costo). No
  -- contiene datos de nadie; alcance de organización es suficiente.
  foreach t in array array['partidas'] loop
    execute format($f$
      create policy %1$s_lectura on canonico.%1$I
        for select using (organizacion_id = canonico.org_actual());
      create policy %1$s_escritura on canonico.%1$I
        for all using (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;

  -- `cuentas` y `cuenta_alias` son tesorería: banco y últimos dígitos de las
  -- cuentas de la desarrolladora. Un inversionista externo no tiene por qué
  -- verlas, y son alcanzables desde pagos_recibidos.cuenta_id.
  foreach t in array array['cuentas','cuenta_alias'] loop
    execute format($f$
      create policy %1$s_lectura on canonico.%1$I
        for select using (
          organizacion_id = canonico.org_actual()
          and canonico.es_personal_interno()
        );
      create policy %1$s_escritura on canonico.%1$I
        for all using (
          organizacion_id = canonico.org_actual()
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

-- `terceros` es el caso delicado: nombre, RFC, correo y teléfono de compradores,
-- proveedores y socios. Un inversionista solo alcanza a los que están ligados a
-- un proyecto que sí puede ver.
create policy terceros_lectura on canonico.terceros
  for select using (
    organizacion_id = canonico.org_actual()
    and (
      canonico.es_personal_interno()
      or exists (
        select 1 from canonico.unidades_venta uv
        where uv.cliente_id = terceros.id
          and uv.proyecto_id in (select canonico.proyectos_visibles())
      )
      or exists (
        select 1 from canonico.inversionistas i
        where i.tercero_id = terceros.id
          and i.proyecto_id in (select canonico.proyectos_visibles())
      )
    )
  );

create policy terceros_escritura on canonico.terceros
  for all using (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin','editor')
  );

-- -----------------------------------------------------------------------------
-- Proyectos y datos no sensibles a costos
-- -----------------------------------------------------------------------------
-- Visibles para cualquier rol con acceso al proyecto, incluido inversionista.
-- -----------------------------------------------------------------------------
create policy proyectos_lectura on canonico.proyectos
  for select using (id in (select canonico.proyectos_visibles()));

create policy proyectos_escritura on canonico.proyectos
  for all using (
    organizacion_id = canonico.org_actual()
    and canonico.rol_actual() in ('owner','admin','editor')
  );

do $$
declare t text;
begin
  foreach t in array array[
    'unidades','unidades_venta','avance_obra','licencias','supuestos_proyecto'
  ] loop
    execute format($f$
      create policy %1$s_lectura on canonico.%1$I
        for select using (proyecto_id in (select canonico.proyectos_visibles()));
      create policy %1$s_escritura on canonico.%1$I
        for all using (
          proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

-- unidad_venta_componente no lleva proyecto_id; hereda del padre.
-- Necesita política de escritura además de la de lectura: con RLS forzado y
-- solo SELECT, ningún rol de aplicación podría insertar el puente de una unidad
-- fusionada. Falla cerrado, no es una fuga — pero es el tipo de bloqueo que
-- alguien "arregla" desactivando RLS en la tabla, y ahí sí se vuelve una.
create policy componente_lectura on canonico.unidad_venta_componente
  for select using (
    unidad_venta_id in (
      select id from canonico.unidades_venta
      where proyecto_id in (select canonico.proyectos_visibles())
    )
  );

create policy componente_escritura on canonico.unidad_venta_componente
  for all using (
    canonico.rol_actual() in ('owner','admin','editor')
    and unidad_venta_id in (
      select id from canonico.unidades_venta
      where proyecto_id in (select canonico.proyectos_visibles())
    )
  );

-- -----------------------------------------------------------------------------
-- Datos sensibles a costos y capital
-- -----------------------------------------------------------------------------
-- Aquí es donde el rol inversionista queda fuera: canonico.puede_ver_costos()
-- devuelve falso para él.
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'gastos','presupuesto','comisiones','movimientos_capital',
    'traspasos_internos','prestamos','prestamo_movimientos','inversionistas'
  ] loop
    execute format($f$
      create policy %1$s_lectura on canonico.%1$I
        for select using (
          proyecto_id in (select canonico.proyectos_visibles())
          and canonico.puede_ver_costos(proyecto_id)
        );
      create policy %1$s_escritura on canonico.%1$I
        for all using (
          proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

-- Cobranza: el inversionista sí ve ingresos (es su retorno), no ve costos.
do $$
declare t text;
begin
  foreach t in array array['plan_pagos','pagos_recibidos'] loop
    execute format($f$
      create policy %1$s_lectura on canonico.%1$I
        for select using (proyecto_id in (select canonico.proyectos_visibles()));
      create policy %1$s_escritura on canonico.%1$I
        for all using (
          proyecto_id in (select canonico.proyectos_visibles())
          and canonico.rol_actual() in ('owner','admin','editor')
        );
    $f$, t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Ingesta: solo editores y superiores. Un inversionista nunca toca el pipeline.
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['documentos','perfiles_mapeo','reglas_ruteo','corridas','renglones'] loop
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
-- Nota sobre el ETL de carga inicial
-- -----------------------------------------------------------------------------
-- La migración histórica corre con la service_role de Supabase, que evita RLS
-- por diseño. Es correcto para una carga puntual y auditada. Toda ruta de la
-- aplicación (incluido el asistente conversacional) usa la clave anónima con
-- el JWT del usuario, y por lo tanto queda sujeta a estas políticas.
-- =============================================================================
