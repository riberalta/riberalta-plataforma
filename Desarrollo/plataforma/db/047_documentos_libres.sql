-- =============================================================================
-- 047 · Motor de documentos libres: el agente interpreta, el usuario confirma
-- =============================================================================
--
-- Task 062, 28-oct-2026. Un contrato de venta, de obra o un documento de
-- terreno se sube en cualquier formato; un modelo lo transcribe y extrae sus
-- términos; el CÓDIGO (no el modelo) los expande a filas propuestas en
-- `ingesta.renglones`; el usuario ve qué entendió y cómo cambia la base; y
-- solo con su confirmación `aplicar_corrida` escribe en `canonico`.
--
-- Esta migración:
--   1. `ingesta.corridas` gana `modo` ('hoja' | 'documento'), `modelo`,
--      `prompt_version` e `interpretacion` (lo que el agente entendió, con sus
--      citas y dudas — staging, nunca `canonico`; regla 4).
--   2. `ingesta.documento_texto`: el texto por página/hoja del documento, para
--      que la pantalla muestre la cita y el candado de cifras la compare. Mismo
--      nombre de columnas que el `documento_paginas` del task 058, que le
--      agregará `tsv` cuando llegue la búsqueda.
--   3. `ingesta.tipo_documento` + 'word'.
--   4. `canonico.cerrar_version` acepta `contratos_obra` (era bitemporal desde
--      la 024 pero no estaba en la lista blanca).
--   5. `ingesta.aplicar_corrida`: ramas `canonico.plan_pagos`,
--      `canonico.unidades_venta` (solo columnas en lista blanca) y
--      `canonico.contratos_obra`. Devuelve además `efectos`: lo que cerró y lo
--      que cambió, con montos sumados aquí (regla 1: ninguna suma de dinero en
--      TypeScript ni en el modelo).
--   6. `ingesta.simular_corrida`: devuelve `efectos` + lo nuevo por destino,
--      medido dentro de la misma subtransacción que siempre revierte. Las filas
--      que la aplicación insertó o cerró son las de `conocido_desde = now()` /
--      `conocido_hasta = now()`: `now()` es la hora de inicio de la
--      transacción, así que solo coincide con lo que esta simulación escribió.
--
-- Compatibilidad: la forma de `simular_corrida` crece (llaves nuevas), no
-- cambia; `lib/ingesta/promocion.ts` la sigue pidiendo como `::text` (el
-- 6-sep-2026 se rompió "Ver impacto" por números contra textos). Los montos
-- nuevos salen como texto (`::text`) por la misma razón.
-- =============================================================================

alter type ingesta.tipo_documento add value if not exists 'word';

begin;

-- -----------------------------------------------------------------------------
-- 1. La corrida sabe si es de hoja o de documento
-- -----------------------------------------------------------------------------
alter table ingesta.corridas
  add column modo text not null default 'hoja'
    constraint corridas_modo_check check (modo in ('hoja', 'documento')),
  add column modelo text,
  add column prompt_version text,
  add column interpretacion jsonb;

comment on column ingesta.corridas.modo is
  'hoja = Excel con perfil de mapeo (task 022); documento = archivo libre leído por un modelo y confirmado por un humano (task 062).';
comment on column ingesta.corridas.interpretacion is
  'Lo que el agente entendió del documento (tipo, resumen, términos con cita y dudas). Staging: nada de aquí es un hecho hasta aplicar_corrida.';

-- -----------------------------------------------------------------------------
-- 2. Texto por página
-- -----------------------------------------------------------------------------
create table ingesta.documento_texto (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid not null references canonico.proyectos(id) on delete cascade,
  documento_id     uuid not null references ingesta.documentos(id) on delete cascade,
  pagina           int  not null check (pagina >= 1),
  texto            text not null,
  metodo           text not null
    check (metodo in ('ocr_modelo', 'capa_texto', 'docx', 'hoja', 'texto')),
  creado_en        timestamptz not null default now(),
  constraint documento_texto_pagina_uk unique (documento_id, pagina)
);

comment on table ingesta.documento_texto is
  'Texto de cada página (u hoja) de un documento leído por la ingesta libre (task 062). La cita de la pantalla de confirmación y el candado de cifras salen de aquí.';

alter table ingesta.documento_texto enable row level security;
alter table ingesta.documento_texto force row level security;

create policy documento_texto_lectura on ingesta.documento_texto
  for select using (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
  );
create policy documento_texto_insercion on ingesta.documento_texto
  for insert with check (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );
create policy documento_texto_actualizacion on ingesta.documento_texto
  for update using (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  ) with check (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );
create policy documento_texto_borrado on ingesta.documento_texto
  for delete using (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );

-- -----------------------------------------------------------------------------
-- 4. cerrar_version: + contratos_obra. Cuerpo de la 026 (con
--    `es_conexion_de_sistema()`), no el de la 011: la review del 062 encontró
--    que la primera versión de esta migración copiaba el de la 011 y deshacía
--    en silencio la corrección de la 026.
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
  if p_tabla not in ('gastos','presupuesto','plan_pagos','supuestos_proyecto','contratos_obra') then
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

-- -----------------------------------------------------------------------------
-- 5. aplicar_corrida: ramas de documento
-- -----------------------------------------------------------------------------
-- Gastos y pagos_recibidos: idénticos a la 032. Las tres ramas nuevas solo las
-- produce una corrida en modo 'documento' (task 062); confían en el
-- corridaId igual que el resto de la función (ver el comentario de la 032),
-- pero SÍ verifican que cada id que trae la propuesta (unidad, partida,
-- contrato a reemplazar) pertenezca al proyecto u organización de la corrida:
-- esos ids los eligió un humano en un formulario, no salieron de la base.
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
  v_unidad          canonico.unidades_venta%rowtype;
  v_filas_insertadas int;
  v_conteo_gastos   int := 0;
  v_conteo_pagos    int := 0;
  v_conteo_plan     int := 0;
  v_conteo_unidades int := 0;
  v_conteo_obra     int := 0;
  v_contrato_nuevo  uuid;
  v_gastos_religados int := 0;
  v_unidades_cerradas uuid[] := '{}';
  v_planes_cerrados jsonb := '[]'::jsonb;
  v_unidades_cambios jsonb := '[]'::jsonb;
  v_contratos_cerrados jsonb := '[]'::jsonb;
  v_cerrado         record;
  v_cambios         jsonb;
  v_campo           text;
  v_antes           text;
  v_despues         text;
begin
  -- `for update`: "Guardar correcciones" (que toma la corrida con un
  -- `update … where estado = 'en_revision'`) espera a que esta transacción
  -- termine y entonces ya no la encuentra en revisión. Review del 062.
  select * into v_corrida from ingesta.corridas where id = p_corrida_id for update;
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

  -- Un documento se aplica completo o no se aplica: descartar un pago suelto
  -- dejaría el plan de la unidad truncado (se cierra el vigente entero) y lo
  -- simulado ya no sería lo aplicado. Las decisiones de un documento pasan por
  -- "Guardar correcciones", no por las acciones de renglón. Review del 062.
  if v_corrida.modo = 'documento' and exists (
    select 1 from ingesta.renglones
    where corrida_id = p_corrida_id and estado in ('descartado', 'corregido')
  ) then
    raise exception 'Un documento se aplica completo: hay renglones descartados o corregidos uno por uno en la corrida %', p_corrida_id;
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
      v_cuenta_id := ingesta._resolver_cuenta(
        v_corrida.organizacion_id,
        v_propuesta -> 'cuenta' ->> 'nombre'
      );

      insert into canonico.pagos_recibidos (
        organizacion_id, proyecto_id, unidad_venta_id, cliente_id, cuenta_id,
        concepto, monto, fecha_recibido, forma_pago, canal, nota,
        origen, documento_id, fuente_ref, perfil_id, business_key, creado_por
      ) values (
        v_corrida.organizacion_id, v_corrida.proyecto_id, null, v_cliente_id, v_cuenta_id,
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

      get diagnostics v_filas_insertadas = row_count;
      if v_filas_insertadas > 0 then
        v_conteo_pagos := v_conteo_pagos + 1;
      end if;

    -- --- Task 062: plan de pagos de un contrato de venta --------------------
    elsif v_renglon.destino = 'canonico.plan_pagos' then
      select * into v_unidad from canonico.unidades_venta
        where id = (v_propuesta ->> 'unidadVentaId')::uuid
          and proyecto_id = v_corrida.proyecto_id;
      if not found then
        raise exception 'La unidad del renglón % no es de este proyecto', v_renglon.id;
      end if;

      -- La primera vez que esta corrida toca la unidad, su plan vigente se
      -- cierra completo (nunca se borra: bitemporal), igual que
      -- `cobranza:pactado`. Se mide antes de cerrarlo para el panel.
      if not (v_unidad.id = any(v_unidades_cerradas)) then
        v_unidades_cerradas := v_unidades_cerradas || v_unidad.id;

        -- `de_hoja`: el plan vigente vino de una hoja de cobranza
        -- (`cobranza:pactado` deja `fuente_ref.archivo`). Hallazgo del
        -- 28-oct-2026 con PH-02 de Águilas: la hoja trae el calendario real
        -- (mismo total, otras fechas) y el contrato los términos originales;
        -- aplicar el contrato reemplaza ese calendario, y la pantalla lo dice.
        select count(*) as pagos, sum(monto) as total,
               coalesce(bool_or(fuente_ref ? 'archivo'), false) as de_hoja
          into v_cerrado
          from canonico.plan_pagos
          where unidad_venta_id = v_unidad.id
            and conocido_hasta is null and vigente_hasta is null;

        if v_cerrado.pagos > 0 then
          v_planes_cerrados := v_planes_cerrados || jsonb_build_object(
            'unidad', v_unidad.etiqueta,
            'pagos', v_cerrado.pagos,
            'total', v_cerrado.total::text,
            'de_hoja', v_cerrado.de_hoja
          );
          perform canonico.cerrar_version('plan_pagos', p.id)
            from canonico.plan_pagos p
            where p.unidad_venta_id = v_unidad.id
              and p.conocido_hasta is null and p.vigente_hasta is null;
        end if;
      end if;

      v_cliente_id := nullif(v_propuesta ->> 'clienteId', '')::uuid;
      if v_cliente_id is not null and not exists (
        select 1 from canonico.terceros
        where id = v_cliente_id and organizacion_id = v_corrida.organizacion_id
      ) then
        raise exception 'El cliente del renglón % no es de esta organización', v_renglon.id;
      end if;
      if v_cliente_id is null then
        v_cliente_id := ingesta._resolver_tercero(
          v_corrida.organizacion_id,
          v_propuesta ->> 'clienteNombre',
          '{"es_cliente": true}'::jsonb
        );
      end if;

      insert into canonico.plan_pagos (
        organizacion_id, proyecto_id, unidad_venta_id, cliente_id, concepto, numero_pago,
        monto, fecha_programada, origen, documento_id, fuente_ref, business_key
      ) values (
        v_corrida.organizacion_id, v_corrida.proyecto_id, v_unidad.id, v_cliente_id,
        (v_propuesta ->> 'concepto')::canonico.concepto_cobro,
        (v_propuesta ->> 'numeroPago')::int,
        (v_propuesta ->> 'monto')::numeric,
        (v_propuesta ->> 'fechaProgramada')::date,
        'contrato', v_corrida.documento_id,
        jsonb_build_object('corrida', p_corrida_id, 'pagina', v_propuesta -> 'pagina', 'renglon', v_renglon.fila),
        v_renglon.business_key
      );
      v_conteo_plan := v_conteo_plan + 1;

    -- --- Task 062: campos de la ficha de la unidad (solo los palomeados) ----
    elsif v_renglon.destino = 'canonico.unidades_venta' then
      select * into v_unidad from canonico.unidades_venta
        where id = (v_propuesta ->> 'unidadVentaId')::uuid
          and proyecto_id = v_corrida.proyecto_id
        for update;
      if not found then
        raise exception 'La unidad del renglón % no es de este proyecto', v_renglon.id;
      end if;

      v_cambios := coalesce(v_propuesta -> 'cambios', '{}'::jsonb);
      for v_campo in select jsonb_object_keys(v_cambios) loop
        if v_campo not in ('precio_lista', 'cliente_nombre', 'fecha_venta', 'estatus') then
          raise exception 'Campo % de unidades_venta no se cambia desde un documento', v_campo;
        end if;
      end loop;

      if v_cambios ? 'precio_lista' then
        v_antes := v_unidad.precio_lista::text;
        update canonico.unidades_venta
          set precio_lista = (v_cambios ->> 'precio_lista')::numeric
          where id = v_unidad.id
          returning precio_lista::text into v_despues;
        v_unidades_cambios := v_unidades_cambios || jsonb_build_object(
          'unidad', v_unidad.etiqueta, 'campo', 'precio_lista', 'antes', v_antes, 'despues', v_despues);
      end if;
      if v_cambios ? 'cliente_nombre' then
        select nombre into v_antes from canonico.terceros where id = v_unidad.cliente_id;
        v_cliente_id := ingesta._resolver_tercero(
          v_corrida.organizacion_id, v_cambios ->> 'cliente_nombre', '{"es_cliente": true}'::jsonb);
        update canonico.unidades_venta set cliente_id = v_cliente_id where id = v_unidad.id;
        select nombre into v_despues from canonico.terceros where id = v_cliente_id;
        v_unidades_cambios := v_unidades_cambios || jsonb_build_object(
          'unidad', v_unidad.etiqueta, 'campo', 'cliente', 'antes', v_antes, 'despues', v_despues);
      end if;
      if v_cambios ? 'fecha_venta' then
        -- ISO o nada: un '03/04/2026' se leería según DateStyle.
        if (v_cambios ->> 'fecha_venta') !~ '^\d{4}-\d{2}-\d{2}$' then
          raise exception 'fecha_venta % no es AAAA-MM-DD (renglón %)', v_cambios ->> 'fecha_venta', v_renglon.id;
        end if;
        v_antes := v_unidad.fecha_venta::text;
        update canonico.unidades_venta
          set fecha_venta = (v_cambios ->> 'fecha_venta')::date where id = v_unidad.id;
        v_unidades_cambios := v_unidades_cambios || jsonb_build_object(
          'unidad', v_unidad.etiqueta, 'campo', 'fecha_venta', 'antes', v_antes, 'despues', v_cambios ->> 'fecha_venta');
      end if;
      if v_cambios ? 'estatus' then
        v_antes := v_unidad.estatus::text;
        update canonico.unidades_venta
          set estatus = (v_cambios ->> 'estatus')::canonico.estatus_venta where id = v_unidad.id;
        v_unidades_cambios := v_unidades_cambios || jsonb_build_object(
          'unidad', v_unidad.etiqueta, 'campo', 'estatus', 'antes', v_antes, 'despues', v_cambios ->> 'estatus');
      end if;

      update canonico.unidades_venta
        set actualizado_en = now(), actualizado_por = p_usuario_id
        where id = v_unidad.id;
      v_conteo_unidades := v_conteo_unidades + 1;

    -- --- Task 062: contrato de obra ------------------------------------------
    elsif v_renglon.destino = 'canonico.contratos_obra' then
      v_partida_id := (v_propuesta ->> 'partidaId')::uuid;
      if v_partida_id is null or not exists (
        select 1 from canonico.partidas
        where id = v_partida_id and organizacion_id = v_corrida.organizacion_id
      ) then
        raise exception 'La partida del renglón % no es de esta organización', v_renglon.id;
      end if;

      v_vigente_id := nullif(v_propuesta ->> 'reemplazaA', '')::uuid;
      if v_vigente_id is not null then
        select id, codigo, monto_contratado into v_cerrado
          from canonico.contratos_obra
          where id = v_vigente_id and proyecto_id = v_corrida.proyecto_id
            and conocido_hasta is null and vigente_hasta is null;
        if not found then
          raise exception 'El contrato a reemplazar (renglón %) no está vigente en este proyecto', v_renglon.id;
        end if;
        v_contratos_cerrados := v_contratos_cerrados || jsonb_build_object(
          'codigo', v_cerrado.codigo, 'monto', v_cerrado.monto_contratado::text);
        perform canonico.cerrar_version('contratos_obra', v_vigente_id);
      end if;

      v_beneficiario_id := ingesta._resolver_tercero(
        v_corrida.organizacion_id,
        v_propuesta ->> 'contratistaNombre',
        '{"es_proveedor": true}'::jsonb
      );
      if v_beneficiario_id is null then
        raise exception 'El renglón % no trae contratista', v_renglon.id;
      end if;

      insert into canonico.contratos_obra (
        organizacion_id, proyecto_id, tercero_id, partida_id, codigo, descripcion,
        monto_contratado, anticipo_pct, retencion_pct,
        fecha_firma, fecha_inicio, fecha_fin_pactada, nota,
        origen, documento_id, fuente_ref, business_key, reemplaza_a, creado_por
      ) values (
        v_corrida.organizacion_id, v_corrida.proyecto_id, v_beneficiario_id, v_partida_id,
        v_propuesta ->> 'codigo', v_propuesta ->> 'descripcion',
        (v_propuesta ->> 'montoContratado')::numeric,
        (v_propuesta ->> 'anticipoPct')::numeric,
        (v_propuesta ->> 'retencionPct')::numeric,
        (v_propuesta ->> 'fechaFirma')::date,
        (v_propuesta ->> 'fechaInicio')::date,
        (v_propuesta ->> 'fechaFinPactada')::date,
        v_propuesta ->> 'nota',
        -- `contratos_obra.origen` tiene check (excel|pdf|manual|reconstruido|api,
        -- 024): un documento leído es 'pdf' aunque haya llegado como Word; el
        -- formato real vive en ingesta.documentos.tipo.
        'pdf', v_corrida.documento_id,
        jsonb_build_object('corrida', p_corrida_id, 'pagina', v_propuesta -> 'pagina'),
        v_renglon.business_key, v_vigente_id, p_usuario_id
      )
      returning id into v_contrato_nuevo;

      -- 🚨 Review del 062 (HIGH): los pagos ligados a la versión que se cierra
      -- pasan a la nueva. Sin esto, `v_contratos_obra` (que suma `pagado` por
      -- `contrato_id`) mostraba el contrato reemplazado con pagado = 0. Solo
      -- los gastos vigentes; las versiones cerradas de un gasto conservan su
      -- liga histórica. Mismo tipo de escritura que `asignarContratoAGastos()`
      -- (la liga no es un hecho versionado).
      if v_vigente_id is not null then
        update canonico.gastos
          set contrato_id = v_contrato_nuevo
          where contrato_id = v_vigente_id
            and conocido_hasta is null and vigente_hasta is null;
        get diagnostics v_filas_insertadas = row_count;
        v_gastos_religados := v_gastos_religados + v_filas_insertadas;
      end if;
      v_conteo_obra := v_conteo_obra + 1;

    else
      raise exception
        'Destino % no soportado por aplicar_corrida (renglón %)',
        v_renglon.destino, v_renglon.id;
    end if;

    update ingesta.renglones set estado = 'promovido' where id = v_renglon.id;
  end loop;

  return jsonb_build_object(
    'gastos', v_conteo_gastos,
    'pagos_recibidos', v_conteo_pagos,
    'plan_pagos', v_conteo_plan,
    'unidades_venta', v_conteo_unidades,
    'contratos_obra', v_conteo_obra,
    'efectos', jsonb_build_object(
      'planes_cerrados', v_planes_cerrados,
      'unidades_cambios', v_unidades_cambios,
      'contratos_cerrados', v_contratos_cerrados,
      'gastos_religados', v_gastos_religados
    )
  );
end $$;

revoke execute on function ingesta.aplicar_corrida(uuid, uuid) from public;

comment on function ingesta.aplicar_corrida(uuid, uuid) is
  'Cuerpo compartido de simular_corrida y promover_corrida. p_usuario_id lo '
  'pone la Server Action que ya verificó el alcance (lib/db/alcance.ts). '
  'Destinos: gastos y pagos_recibidos (hojas, 026/032); plan_pagos, '
  'unidades_venta y contratos_obra (documentos libres, 047 / task 062), que '
  'verifican que unidad, partida y contrato a reemplazar sean del proyecto.';

-- -----------------------------------------------------------------------------
-- 5b. promover_corrida: solo desde en_revision (review del 062)
-- -----------------------------------------------------------------------------
create or replace function ingesta.promover_corrida(p_corrida_id uuid, p_usuario_id uuid)
returns jsonb
language plpgsql
as $$
declare
  v_conteos jsonb;
  v_filas   int;
begin
  v_conteos := ingesta.aplicar_corrida(p_corrida_id, p_usuario_id);

  update ingesta.corridas
  set estado = 'promovida', promovida_por = p_usuario_id, promovida_en = now()
  where id = p_corrida_id and estado = 'en_revision';
  get diagnostics v_filas = row_count;
  if v_filas <> 1 then
    raise exception 'La corrida % cambió de estado mientras se aplicaba', p_corrida_id;
  end if;

  return v_conteos;
end $$;

revoke execute on function ingesta.promover_corrida(uuid, uuid) from public;

-- -----------------------------------------------------------------------------
-- 6. simular_corrida: + efectos y lo nuevo por destino
-- -----------------------------------------------------------------------------
create or replace function ingesta.simular_corrida(p_corrida_id uuid, p_usuario_id uuid)
returns jsonb
language plpgsql
as $$
declare
  v_proyecto_id      uuid;
  v_organizacion_id  uuid;
  v_antes            jsonb;
  v_despues          jsonb;
  v_conteos          jsonb;
  v_terceros_antes   uuid[];
  v_proveedores_nuevos jsonb;
  v_planes_nuevos    jsonb;
  v_contratos_nuevos jsonb;
  v_advertencias     jsonb;
begin
  select proyecto_id, organizacion_id into v_proyecto_id, v_organizacion_id
    from ingesta.corridas where id = p_corrida_id;
  if v_proyecto_id is null then
    raise exception 'Corrida % no existe o no tiene proyecto', p_corrida_id;
  end if;

  select to_jsonb(v) into v_antes from lectura.v_pyl v where v.proyecto_id = v_proyecto_id;

  select coalesce(array_agg(id), '{}')
    into v_terceros_antes
    from canonico.terceros
    where organizacion_id = v_organizacion_id;

  begin
    v_conteos := ingesta.aplicar_corrida(p_corrida_id, p_usuario_id);

    select to_jsonb(v) into v_despues from lectura.v_pyl v where v.proyecto_id = v_proyecto_id;

    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by nombre), '[]'::jsonb)
      into v_proveedores_nuevos
      from canonico.terceros
      where organizacion_id = v_organizacion_id
        and not (id = any(v_terceros_antes));

    -- Plan nuevo por unidad: lo que esta transacción insertó (conocido_desde
    -- = now(), la hora de inicio de la transacción).
    select coalesce(jsonb_agg(x order by x ->> 'unidad'), '[]'::jsonb)
      into v_planes_nuevos
      from (
        select jsonb_build_object(
          'unidad', u.etiqueta,
          'pagos', count(*),
          'total', sum(p.monto)::text,
          'primera', min(p.fecha_programada)::text,
          'ultima', max(p.fecha_programada)::text,
          'precio_lista', u.precio_lista::text,
          'cuadra', (u.precio_lista is not null and sum(p.monto) = round(u.precio_lista, 2)),
          -- El cliente del plan nuevo (el del contrato), no el de la ficha:
          -- si difieren, lo dice `advertencias`.
          'cliente', t.nombre
        ) as x
        from canonico.plan_pagos p
        join canonico.unidades_venta u on u.id = p.unidad_venta_id
        left join canonico.terceros t on t.id = p.cliente_id
        where p.proyecto_id = v_proyecto_id
          and p.conocido_desde = now() and p.conocido_hasta is null
        group by u.etiqueta, u.precio_lista, t.nombre
      ) s;

    select coalesce(jsonb_agg(jsonb_build_object(
             'contratista', t.nombre, 'partida', pa.nombre, 'codigo', c.codigo,
             'monto', c.monto_contratado::text) order by t.nombre), '[]'::jsonb)
      into v_contratos_nuevos
      from canonico.contratos_obra c
      join canonico.terceros t on t.id = c.tercero_id
      join canonico.partidas pa on pa.id = c.partida_id
      where c.proyecto_id = v_proyecto_id
        and c.conocido_desde = now() and c.conocido_hasta is null;

    -- Advertencias que se calculan aquí, no en pantalla: la unidad ya tenía
    -- otro cliente distinto al del plan nuevo.
    select coalesce(jsonb_agg(distinct jsonb_build_object(
             'unidad', u.etiqueta,
             'tipo', 'cliente_distinto',
             'en_base', tu.nombre,
             'en_documento', tp.nombre)), '[]'::jsonb)
      into v_advertencias
      from canonico.plan_pagos p
      join canonico.unidades_venta u on u.id = p.unidad_venta_id
      join canonico.terceros tu on tu.id = u.cliente_id
      join canonico.terceros tp on tp.id = p.cliente_id
      where p.proyecto_id = v_proyecto_id
        and p.conocido_desde = now() and p.conocido_hasta is null
        and u.cliente_id <> p.cliente_id;

    raise exception using errcode = 'P0001', message = '__simulacion_ok__';
  exception
    when others then
      if sqlerrm <> '__simulacion_ok__' then
        raise;
      end if;
  end;

  return jsonb_build_object(
    'antes', v_antes,
    'despues', v_despues,
    'conteos', v_conteos,
    'proveedores_nuevos', v_proveedores_nuevos,
    'planes_nuevos', v_planes_nuevos,
    'contratos_nuevos', v_contratos_nuevos,
    'advertencias', v_advertencias
  );
end $$;

revoke execute on function ingesta.simular_corrida(uuid, uuid) from public;

comment on function ingesta.simular_corrida(uuid, uuid) is
  'Panel de impacto: v_pyl antes/después, proveedores_nuevos (039) y, desde la '
  '047 (task 062), el diff por destino: planes_nuevos y contratos_nuevos '
  '(lo insertado en esta transacción), conteos.efectos (lo cerrado y lo '
  'cambiado) y advertencias. Llama a aplicar_corrida dentro de un bloque que '
  'siempre revierte — nunca escribe en canonico de verdad. Montos como texto.';

commit;
