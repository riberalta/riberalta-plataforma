-- =============================================================================
-- Rollback de 026 · Quita las tres funciones de promoción y los tres
-- resolvers de catálogo, y devuelve canonico.cerrar_version() a como la
-- dejó la 011 (sin el escape hatch de conexión de sistema).
-- =============================================================================
-- Limpio: 026 no crea tablas ni columnas, solo funciones. `drop function`
-- no pierde ningún dato — nada en canonico depende de que estas funciones
-- existan para seguir siendo consistente; solo dejan de poder promoverse
-- corridas nuevas hasta que se vuelva a aplicar.
--
-- El protocolo completo está en `rollback/PROTOCOLO.md`.
-- =============================================================================

begin;

drop function if exists ingesta.promover_corrida(uuid, uuid);
drop function if exists ingesta.simular_corrida(uuid, uuid);
drop function if exists ingesta.aplicar_corrida(uuid, uuid);
drop function if exists ingesta._resolver_cuenta(uuid, text);
drop function if exists ingesta._resolver_partida(uuid, text, jsonb);
drop function if exists ingesta._resolver_tercero(uuid, text, jsonb);

-- Cuerpo exacto de la 011 — sin `canonico.es_conexion_de_sistema()`.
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

-- Restituye el comentario exacto de la 006 (`create or replace function` NO
-- lo revierte solo: el comentario es un catálogo aparte y la 026 lo
-- sobreescribió con texto que describe el escape hatch de "conexión de
-- sistema" que este rollback acaba de quitar. Sin esto, un `\df+` después de
-- revertir describiría una función que ya no existe. Encontrado en code
-- review independiente, 2-sep-2026, verificado contra una desechable.
comment on function canonico.cerrar_version(text, uuid) is
  'Cierra la versión actual de un hecho. Verifica tenant y rol en el cuerpo: al ser SECURITY DEFINER, RLS no la protege.';

commit;
