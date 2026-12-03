-- =============================================================================
-- Rollback de 047 · motor de documentos libres (task 062)
-- =============================================================================
-- Deja aplicar_corrida y simular_corrida como en la 032/038, y cerrar_version
-- y promover_corrida como en la 026. Tira ingesta.documento_texto y las columnas nuevas de
-- corridas.
--
-- ⚠️ Lo que NO se deshace: el valor 'word' de ingesta.tipo_documento (Postgres
-- no quita valores de un enum) y los hechos que una corrida de documento ya
-- haya escrito en canonico (plan_pagos/contratos_obra con origen 'contrato' y
-- documento_id). Si hay corridas en modo documento, el rollback se niega:
-- revisarlas a mano primero.
-- =============================================================================

begin;

do $$
begin
  if exists (select 1 from ingesta.corridas where modo = 'documento') then
    raise exception 'Hay corridas en modo documento: revisarlas antes de revertir la 047';
  end if;
end $$;

drop table if exists ingesta.documento_texto;

alter table ingesta.corridas
  drop column if exists interpretacion,
  drop column if exists prompt_version,
  drop column if exists modelo,
  drop column if exists modo;

-- cerrar_version y promover_corrida: los cuerpos de la 026, tal cual.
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

commit;

-- aplicar_corrida (032) y simular_corrida (038): se restauran reaplicando
-- esos archivos, que son `create or replace` idempotentes.
\ir ../032_pagos_recibidos_cuenta_id.sql
\ir ../038_proveedores_nuevos_en_panel_de_impacto.sql
