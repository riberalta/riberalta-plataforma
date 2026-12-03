-- =============================================================================
-- 026 · Promoción de staging a canónico: aplicar_corrida, simular_corrida,
--       promover_corrida — task 010 §7, ejecutado y retargeteado por el
--       task 022 Fase C.
-- =============================================================================
-- Diseño heredado de task 010, sin re-litigar sus cuatro decisiones (Decisión
-- 1: simulación transaccional compartiendo un solo cuerpo con la promoción;
-- Decisión 2: auto-aprobación de dinero apagada — todo pasa por revisión
-- humana antes de llegar aquí; Decisión 3: el modelo nunca propone una cifra).
--
-- 🚨 UNA DESVIACIÓN DEL DISEÑO ORIGINAL, ENCONTRADA Y VERIFICADA EL 2-SEP-2026,
-- ANTES DE ESCRIBIR ESTE ARCHIVO — no se absorbe en silencio:
--
-- Task 010 asumía `aplicar_corrida(uuid)`/`promover_corrida(uuid)` sin más
-- parámetros, confiando en que `auth.uid()` resolviera quién llama (igual que
-- `cerrar_version()`, `org_actual()`, `rol_actual()`). Verificado con una
-- consulta directa contra la conexión REAL de la aplicación
-- (`select auth.uid()` vía el mismo `DATABASE_URL` que usa `lib/db/index.ts`):
-- **`auth.uid()` es NULL bajo esa conexión, siempre** — es el pooler de
-- Supavisor con el rol `postgres`, sin JWT de por medio, exactamente la razón
-- por la que la 019 movió el aislamiento a TypeScript. Consecuencia real:
-- el candado interno de `cerrar_version()` (`rol_actual() not in (...)`)
-- nunca ha podido rechazar nada desde esta conexión — ni una fila, para
-- ningún tenant — porque `not NULL` es NULL, y `if NULL then` no dispara la
-- excepción. Inofensivo hasta hoy porque nada en TypeScript llama a
-- `cerrar_version()` todavía; la Fase C es exactamente lo que empieza a
-- llamarla.
--
-- Decisión (confirmada con Alex, 2-sep-2026): estas tres funciones **reciben
-- `p_usuario_id` como parámetro explícito**, puesto por la Server Action que
-- las llama — la misma que primero verifica, con `seleccionarEn()` sobre
-- `lib/db/alcance.ts`, que la corrida está dentro del alcance del usuario en
-- sesión. El candado real vive en TypeScript, no aquí: estas funciones
-- confían en el `corridaId` que reciben, exactamente como `insertarEn()` y
-- las otras cinco puertas confían en el `Alcance` que ya se verificó antes de
-- llamarlas. Es la Fase D (Server Actions de revisión y promoción, sin
-- empezar) la que de verdad cierra este candado — hasta entonces estas
-- funciones no tienen un llamador real en el producto.
--
-- Y como consecuencia directa del mismo hallazgo: `cerrar_version()` se
-- actualiza en este archivo para reconocer la conexión de sistema
-- (`canonico.es_conexion_de_sistema()`), el mismo escape hatch que
-- `puede_ver_costos()` ya usa desde la 008 — en vez de dejar su candado como
-- código muerto. Con esto, su verificación interna sigue significando algo
-- si alguna vez se llama con un JWT real (p. ej. desde `PostgREST`), y no
-- bloquea a la conexión de sistema que ya está gateada en TypeScript.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- cerrar_version(): reconoce la conexión de sistema, igual que puede_ver_costos()
-- -----------------------------------------------------------------------------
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
    -- `org_actual()` es NULL bajo la conexión de sistema (sin JWT), así que
    -- esta comparación también es NULL ahí — no filtra nada por sí sola. El
    -- `or` de abajo es lo que de verdad decide.
    if not canonico.es_conexion_de_sistema() then
      raise exception 'No autorizado';
    end if;
  end if;

  select
    canonico.es_conexion_de_sistema()
    or canonico.rol_actual() in ('owner','admin')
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

comment on function canonico.cerrar_version(text, uuid) is
  'Cierra la versión vigente de un hecho bitemporal. Desde la 026 reconoce la '
  'conexión de sistema (rolbypassrls + auth.uid() null) como autorizada, igual '
  'que canonico.puede_ver_costos() — antes de esto, su candado nunca podía '
  'confirmar NI rechazar nada bajo esa conexión, por la propagación de NULL '
  'en "not (auth.uid()-dependiente)". El candado real de la promoción vive en '
  'TypeScript (lib/db/alcance.ts), no aquí; ver el encabezado de este archivo.';

-- -----------------------------------------------------------------------------
-- Catálogos: resolver o crear — task 022 §A.6 (ReferenciaCatalogo)
-- -----------------------------------------------------------------------------
-- Alex, 2-sep-2026: terceros y partidas se resuelven por nombre normalizado
-- dentro de la organización, creando uno nuevo si no hay match. Cuentas NO
-- siguen esa regla — a propósito: `canonico.cuenta_alias` ya existe
-- precisamente porque el texto bancario libre no debe generar una fila nueva
-- por cada variación de formato (mismo patrón que ya usa
-- `Contexto.cuenta()` en etl_consolidado.py, el ETL en producción hoy). Sin
-- alias que la reconozca, `cuenta_id` queda null — el dinero no se pierde,
-- solo la atribución de cuenta, exactamente lo que ya pasa cuando el ETL en
-- batch no reconoce un banco.
-- -----------------------------------------------------------------------------

create or replace function ingesta._resolver_tercero(
  p_organizacion_id uuid, p_nombre text, p_marcas jsonb
) returns uuid
language plpgsql
as $$
declare
  v_id uuid;
  v_norm text;
begin
  v_norm := canonico.norm(p_nombre);
  if v_norm is null then
    return null;
  end if;

  select id into v_id
    from canonico.terceros
    where organizacion_id = p_organizacion_id and nombre_norm = v_norm
    limit 1;

  if v_id is null then
    insert into canonico.terceros (organizacion_id, nombre, es_cliente, es_proveedor, es_socio, es_broker)
    values (
      p_organizacion_id, p_nombre,
      coalesce((p_marcas->>'es_cliente')::boolean, false),
      coalesce((p_marcas->>'es_proveedor')::boolean, false),
      coalesce((p_marcas->>'es_socio')::boolean, false),
      coalesce((p_marcas->>'es_broker')::boolean, false)
    )
    returning id into v_id;
  else
    -- Solo sube marcas, nunca las baja — un tercero ya marcado es_proveedor
    -- en una corrida anterior no deja de serlo porque esta no lo mencione.
    update canonico.terceros set
      es_cliente   = es_cliente   or coalesce((p_marcas->>'es_cliente')::boolean, false),
      es_proveedor = es_proveedor or coalesce((p_marcas->>'es_proveedor')::boolean, false),
      es_socio     = es_socio     or coalesce((p_marcas->>'es_socio')::boolean, false),
      es_broker    = es_broker    or coalesce((p_marcas->>'es_broker')::boolean, false),
      actualizado_en = now()
    where id = v_id;
  end if;

  return v_id;
end $$;

comment on function ingesta._resolver_tercero(uuid, text, jsonb) is
  'Resolver-o-crear por nombre normalizado, dentro de la organización. '
  'Race conocida y aceptada, sin corregir aquí: canonico.terceros no tiene '
  'unique(organizacion_id, nombre_norm) — el mismo hueco que documentó el '
  'task 020 §14 (terceros duplicados, ej. "Honorarios CI Banco"). Dos '
  'corridas de proyectos distintos promovidas en el mismo instante, '
  'mencionando un tercero nuevo idéntico, podrían crear dos filas. Dentro de '
  'una sola corrida no hay race: el loop de aplicar_corrida es secuencial.';

create or replace function ingesta._resolver_partida(
  p_organizacion_id uuid, p_nombre text, p_definicion jsonb
) returns uuid
language plpgsql
as $$
declare
  v_id uuid;
  v_norm text;
  v_codigo text;
  v_naturaleza canonico.naturaleza_partida;
begin
  v_norm := canonico.norm(p_nombre);
  if v_norm is null then
    raise exception 'Partida sin nombre — no debería llegar aquí en un renglón aprobado';
  end if;

  select id into v_id
    from canonico.partidas
    where organizacion_id = p_organizacion_id
      and ambito = 'registro'
      and canonico.norm(nombre) = v_norm
    limit 1;

  if v_id is not null then
    return v_id;
  end if;

  v_codigo := left(replace(v_norm, ' ', '_'), 40);
  v_naturaleza := coalesce(
    (p_definicion -> 'naturaleza_por_partida' ->> v_norm)::canonico.naturaleza_partida,
    'otro'
  );

  insert into canonico.partidas (organizacion_id, codigo, nombre, naturaleza, ambito)
  values (p_organizacion_id, v_codigo, p_nombre, v_naturaleza, 'registro')
  on conflict (organizacion_id, ambito, codigo) do nothing
  returning id into v_id;

  if v_id is null then
    -- Perdió la carrera contra otra corrida creando la misma partida en
    -- paralelo — sí protegida, a diferencia de terceros, porque el índice
    -- único (organizacion_id, ambito, codigo) sí existe.
    select id into v_id
      from canonico.partidas
      where organizacion_id = p_organizacion_id and ambito = 'registro' and codigo = v_codigo;
  end if;

  return v_id;
end $$;

comment on function ingesta._resolver_partida(uuid, text, jsonb) is
  'Resolver-o-crear por nombre normalizado. naturaleza sale de '
  'definicion->naturaleza_por_partida del perfil de la corrida (task 022 §3), '
  '"otro" si no está mapeada. Protegida contra la carrera entre corridas '
  'concurrentes vía el índice único real (organizacion_id, ambito, codigo) — '
  'a diferencia de _resolver_tercero, que no tiene esa protección porque el '
  'índice no existe.';

create or replace function ingesta._resolver_cuenta(
  p_organizacion_id uuid, p_texto text
) returns uuid
language sql
stable
as $$
  select ca.cuenta_id
  from canonico.cuenta_alias ca
  join canonico.cuentas c on c.id = ca.cuenta_id
  where c.organizacion_id = p_organizacion_id
    and ca.alias_norm = canonico.norm(p_texto)
  limit 1;
$$;

comment on function ingesta._resolver_cuenta(uuid, text) is
  'Solo matchea contra canonico.cuenta_alias — nunca crea una cuenta nueva a '
  'partir de texto libre (mismo comportamiento que Contexto.cuenta() en '
  'etl_consolidado.py). Sin alias que lo reconozca, cuenta_id queda null: se '
  'pierde la atribución de cuenta, nunca el monto.';

-- -----------------------------------------------------------------------------
-- aplicar_corrida: el cuerpo compartido — task 010 §7
-- -----------------------------------------------------------------------------
-- Dos ramas de promoción, más una tercera añadida en esta migración que el
-- diseño original de 010 no contemplaba (se escribió antes de que existiera
-- ningún perfil que produjera pagos_recibidos):
--
--   canonico.gastos            bitemporal  — cerrar_version() + insert con reemplaza_a
--   canonico.pagos_recibidos   evento      — on conflict (proyecto_id, business_key)
--
-- canonico.movimientos_capital / traspasos_internos / prestamo_movimientos
-- (las tres de evento que SÍ contemplaba el 010) no tienen todavía ningún
-- perfil real que las produzca — modelo_financiero_ai_v1 solo enruta a
-- gastos y pagos_recibidos. Implementarlas ahora sería código sin un solo
-- caso de prueba real: se deja el destino como error explícito hasta que un
-- perfil las necesite de verdad.
-- -----------------------------------------------------------------------------
create or replace function ingesta.aplicar_corrida(p_corrida_id uuid, p_usuario_id uuid)
returns jsonb
language plpgsql
as $$
declare
  v_corrida         ingesta.corridas%rowtype;
  v_perfil          ingesta.perfiles_mapeo%rowtype;
  v_renglon         ingesta.renglones%rowtype;
  v_propuesta       jsonb;
  v_partida_id      uuid;
  v_beneficiario_id uuid;
  v_cuenta_id       uuid;
  v_cliente_id      uuid;
  v_vigente_id      uuid;
  v_filas_insertadas int;
  v_conteo_gastos   int := 0;
  v_conteo_pagos    int := 0;
begin
  select * into v_corrida from ingesta.corridas where id = p_corrida_id;
  if not found then
    raise exception 'Corrida % no existe', p_corrida_id;
  end if;

  if v_corrida.estado <> 'en_revision' then
    raise exception 'Corrida % está en estado % — solo se promueve desde en_revision',
      p_corrida_id, v_corrida.estado;
  end if;

  if exists (
    select 1 from ingesta.renglones where corrida_id = p_corrida_id and estado = 'propuesto'
  ) then
    raise exception 'Quedan renglones sin revisar en la corrida %', p_corrida_id;
  end if;

  select * into v_perfil from ingesta.perfiles_mapeo where id = v_corrida.perfil_id;

  for v_renglon in
    select * from ingesta.renglones
    where corrida_id = p_corrida_id and estado in ('aprobado', 'corregido')
    order by fila
  loop
    v_propuesta := v_renglon.propuesta;
    if v_propuesta is null then
      raise exception 'Renglón % está % sin propuesta — no se puede promover',
        v_renglon.id, v_renglon.estado;
    end if;

    if v_renglon.destino = 'canonico.gastos' then
      v_partida_id := ingesta._resolver_partida(
        v_corrida.organizacion_id,
        v_propuesta -> 'partida' ->> 'nombre',
        v_perfil.definicion
      );
      v_beneficiario_id := ingesta._resolver_tercero(
        v_corrida.organizacion_id,
        v_propuesta -> 'beneficiario' ->> 'nombre',
        v_propuesta -> 'beneficiario' -> 'marca'
      );
      v_cuenta_id := ingesta._resolver_cuenta(
        v_corrida.organizacion_id,
        v_propuesta -> 'cuenta' ->> 'nombre'
      );

      select id into v_vigente_id
        from canonico.gastos
        where proyecto_id = v_corrida.proyecto_id
          and business_key = v_renglon.business_key
          and conocido_hasta is null
          and vigente_hasta is null;

      if v_vigente_id is not null then
        perform canonico.cerrar_version('gastos', v_vigente_id);
      end if;

      insert into canonico.gastos (
        organizacion_id, proyecto_id, partida_id, cuenta_id, beneficiario_id,
        concepto, monto, fecha, forma_pago, folio,
        origen, documento_id, fuente_ref, perfil_id, business_key,
        reemplaza_a, creado_por
      ) values (
        v_corrida.organizacion_id, v_corrida.proyecto_id, v_partida_id, v_cuenta_id, v_beneficiario_id,
        v_propuesta ->> 'concepto',
        (v_propuesta ->> 'monto')::numeric,
        (v_propuesta ->> 'fecha')::date,
        v_propuesta ->> 'formaPago',
        v_propuesta ->> 'folio',
        'excel', v_corrida.documento_id,
        jsonb_build_object('hoja', v_renglon.hoja, 'fila', v_renglon.fila),
        v_corrida.perfil_id, v_renglon.business_key,
        v_vigente_id, p_usuario_id
      );

      v_conteo_gastos := v_conteo_gastos + 1;

    elsif v_renglon.destino = 'canonico.pagos_recibidos' then
      v_cliente_id := ingesta._resolver_tercero(
        v_corrida.organizacion_id,
        v_propuesta -> 'cliente' ->> 'nombre',
        v_propuesta -> 'cliente' -> 'marca'
      );

      insert into canonico.pagos_recibidos (
        organizacion_id, proyecto_id, unidad_venta_id, cliente_id,
        concepto, monto, fecha_recibido, forma_pago, canal, nota,
        origen, documento_id, fuente_ref, perfil_id, business_key, creado_por
      ) values (
        v_corrida.organizacion_id, v_corrida.proyecto_id, null, v_cliente_id,
        coalesce((v_propuesta ->> 'concepto')::canonico.concepto_cobro, 'otro'),
        (v_propuesta ->> 'monto')::numeric,
        (v_propuesta ->> 'fechaRecibido')::date,
        v_propuesta ->> 'formaPago',
        (v_propuesta ->> 'canal')::canonico.canal_venta,
        v_propuesta ->> 'nota',
        'excel', v_corrida.documento_id,
        jsonb_build_object('hoja', v_renglon.hoja, 'fila', v_renglon.fila),
        v_corrida.perfil_id, v_renglon.business_key, p_usuario_id
      )
      on conflict (proyecto_id, business_key) do nothing;

      -- 🚨 Bug real encontrado en code review independiente (task 022, 2-sep-
      -- 2026), verificado contra una desechable: sin `get diagnostics`, este
      -- contador subía aunque el `on conflict do nothing` descartara la fila
      -- por ser un business_key repetido dentro de la misma corrida — el
      -- `conteos.pagos_recibidos` que ve la pantalla (Fase D) podía decir "2"
      -- cuando solo se escribió 1 fila de verdad. No perdía dinero (la vista
      -- de impacto usa lectura.v_pyl, no este contador), pero sí mentía la
      -- cifra informativa. `get diagnostics` mide filas afectadas de verdad.
      get diagnostics v_filas_insertadas = row_count;
      if v_filas_insertadas > 0 then
        v_conteo_pagos := v_conteo_pagos + 1;
      end if;

    else
      raise exception
        'Destino % no soportado por aplicar_corrida — ningún perfil activo lo produce todavía (renglón %)',
        v_renglon.destino, v_renglon.id;
    end if;

    update ingesta.renglones set estado = 'promovido' where id = v_renglon.id;
  end loop;

  return jsonb_build_object('gastos', v_conteo_gastos, 'pagos_recibidos', v_conteo_pagos);
end $$;

revoke execute on function ingesta.aplicar_corrida(uuid, uuid) from public;

comment on function ingesta.aplicar_corrida(uuid, uuid) is
  'Cuerpo compartido de simular_corrida y promover_corrida. p_usuario_id lo '
  'pone la Server Action que ya verificó, con lib/db/alcance.ts, que la '
  'corrida está en el alcance del usuario en sesión — esta función no '
  're-verifica tenant, confía en el corridaId igual que insertarEn() confía '
  'en el Alcance ya resuelto. Ver el encabezado del archivo 026.';

-- -----------------------------------------------------------------------------
-- simular_corrida: promueve de verdad dentro de una subtransacción y la
-- revierte — task 010 Decisión 1, opción C. Mecanismo probado en aislado
-- antes de escribir esto (variables plpgsql sobreviven al rollback de la
-- excepción atrapada; confirmado, no se cayó a la opción B).
-- -----------------------------------------------------------------------------
create or replace function ingesta.simular_corrida(p_corrida_id uuid, p_usuario_id uuid)
returns jsonb
language plpgsql
as $$
declare
  v_proyecto_id uuid;
  v_antes       jsonb;
  v_despues     jsonb;
  v_conteos     jsonb;
begin
  select proyecto_id into v_proyecto_id from ingesta.corridas where id = p_corrida_id;
  if v_proyecto_id is null then
    raise exception 'Corrida % no existe o no tiene proyecto', p_corrida_id;
  end if;

  select to_jsonb(v) into v_antes from lectura.v_pyl v where v.proyecto_id = v_proyecto_id;

  begin
    v_conteos := ingesta.aplicar_corrida(p_corrida_id, p_usuario_id);

    select to_jsonb(v) into v_despues from lectura.v_pyl v where v.proyecto_id = v_proyecto_id;

    raise exception using errcode = 'P0001', message = '__simulacion_ok__';
  exception
    when others then
      if sqlerrm <> '__simulacion_ok__' then
        raise;
      end if;
  end;

  return jsonb_build_object('antes', v_antes, 'despues', v_despues, 'conteos', v_conteos);
end $$;

revoke execute on function ingesta.simular_corrida(uuid, uuid) from public;

comment on function ingesta.simular_corrida(uuid, uuid) is
  'Panel de impacto (ANTES/DESPUÉS de lectura.v_pyl). Llama a aplicar_corrida '
  'dentro de un bloque que siempre revierte — nunca escribe en canonico de '
  'verdad. El "conteos" es informativo (para el resumen de la pantalla), no '
  'se usa para decidir nada.';

-- -----------------------------------------------------------------------------
-- promover_corrida: confirma de verdad. Sin bloque de excepción — si algo
-- falla, la transacción entera se va abajo (task 010 §7).
-- -----------------------------------------------------------------------------
create or replace function ingesta.promover_corrida(p_corrida_id uuid, p_usuario_id uuid)
returns jsonb
language plpgsql
as $$
declare
  v_conteos jsonb;
begin
  v_conteos := ingesta.aplicar_corrida(p_corrida_id, p_usuario_id);

  update ingesta.corridas
  set estado = 'promovida', promovida_por = p_usuario_id, promovida_en = now()
  where id = p_corrida_id;

  return v_conteos;
end $$;

revoke execute on function ingesta.promover_corrida(uuid, uuid) from public;

comment on function ingesta.promover_corrida(uuid, uuid) is
  'Promoción real: staging pasa a canónico y la corrida queda promovida. '
  'p_usuario_id es quien aparece en corridas.promovida_por y en '
  'gastos/pagos_recibidos.creado_por — lo pone la Server Action desde la '
  'sesión ya verificada, nunca auth.uid() (ver encabezado del archivo).';
