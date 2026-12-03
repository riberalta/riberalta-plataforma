-- =============================================================================
-- Rollback de 032 · Restaura ingesta.aplicar_corrida a la definición de la 026
-- (pagos_recibidos sin cuenta_id)
-- =============================================================================

begin;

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

commit;
