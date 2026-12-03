-- =============================================================================
-- Rollback de 038 · Quita `proveedores_nuevos` del panel de impacto
-- =============================================================================
-- Sin pérdida de datos: `simular_corrida()` no escribe nada (corre dentro de
-- una subtransacción que siempre revierte). Este rollback regresa la función
-- a la definición exacta que tenía tras la 026 — verificada con
-- `pg_get_functiondef` contra producción el 10-sep-2026, antes de escribir la
-- 038.
-- =============================================================================

begin;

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

commit;
