-- =============================================================================
-- 038 · Proveedores nuevos, visibles en el panel de impacto de la carga
-- =============================================================================
-- Sale del task 039, Fase 1 (decidido con Alex el 10-sep-2026). Una sola
-- función reemplazada — `create or replace`, cero tablas nuevas, cero cambios
-- de esquema.
--
-- -----------------------------------------------------------------------------
-- El hallazgo que motiva esto (task 039 §1.3)
-- -----------------------------------------------------------------------------
-- `ingesta._resolver_tercero()` (026) ya resuelve-o-crea un `canonico.terceros`
-- por nombre normalizado en cada promoción, **en silencio**: nadie ve que se
-- creó un proveedor nuevo hasta que alguien lo busca a mano en el catálogo. Es
-- justo el objeto que el task 039 pide resolver — "que cada gasto tenga
-- proveedor, registrado antes o en el momento, con visibilidad" — pero la
-- visibilidad es lo que falta, no el registro.
--
-- `ingesta.simular_corrida()` ya corre `aplicar_corrida()` dentro de una
-- subtransacción que siempre revierte (task 010 Decisión 1, opción C) para
-- armar el ANTES/DESPUÉS de `lectura.v_pyl` que ve el panel de impacto. Es el
-- lugar exacto para capturar también qué terceros aparecieron: existen de
-- verdad mientras la subtransacción vive, y desaparecen con el rollback igual
-- que el resto de lo que simula.
--
-- -----------------------------------------------------------------------------
-- Cómo se captura, y por qué por id y no por conteo
-- -----------------------------------------------------------------------------
-- Se guarda el conjunto de `id` de `canonico.terceros` de la organización
-- ANTES de llamar `aplicar_corrida()`, y después se seleccionan los que no
-- estaban en ese conjunto. No un `count(*)` antes/después: dos cargas
-- simuladas en paralelo sobre la misma organización (dos usuarios, dos
-- pestañas) harían que un conteo mienta por una condición de carrera visible
-- solo dentro de cada subtransacción propia — la resta de conjuntos por id no
-- tiene ese problema porque cada simulación ve su propia foto de "antes".
--
-- `nombre`, no más: es un aviso ("estos van a ser terceros nuevos"), no una
-- pantalla de revisión — la revisión de calidad del catálogo (posibles
-- duplicados) es la Fase 3 del task 039, diferida (§3.2).
-- =============================================================================

begin;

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
begin
  select proyecto_id, organizacion_id into v_proyecto_id, v_organizacion_id
    from ingesta.corridas where id = p_corrida_id;
  if v_proyecto_id is null then
    raise exception 'Corrida % no existe o no tiene proyecto', p_corrida_id;
  end if;

  select to_jsonb(v) into v_antes from lectura.v_pyl v where v.proyecto_id = v_proyecto_id;

  -- La foto de "antes" de terceros — task 039 Fase 1. Tomada fuera del bloque
  -- que revierte porque no escribe nada; es una lectura simple.
  select coalesce(array_agg(id), '{}')
    into v_terceros_antes
    from canonico.terceros
    where organizacion_id = v_organizacion_id;

  begin
    v_conteos := ingesta.aplicar_corrida(p_corrida_id, p_usuario_id);

    select to_jsonb(v) into v_despues from lectura.v_pyl v where v.proyecto_id = v_proyecto_id;

    -- Lo que `_resolver_tercero()` acaba de crear dentro de esta misma
    -- subtransacción — todavía visible, un instante antes del rollback.
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by nombre), '[]'::jsonb)
      into v_proveedores_nuevos
      from canonico.terceros
      where organizacion_id = v_organizacion_id
        and not (id = any(v_terceros_antes));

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
    'proveedores_nuevos', v_proveedores_nuevos
  );
end $$;

revoke execute on function ingesta.simular_corrida(uuid, uuid) from public;

comment on function ingesta.simular_corrida(uuid, uuid) is
  'Panel de impacto (ANTES/DESPUÉS de lectura.v_pyl) + proveedores_nuevos '
  '(task 039 Fase 1): los canonico.terceros que _resolver_tercero() crearía '
  'al promover, visibles porque se capturan dentro de la misma '
  'subtransacción que siempre revierte. Llama a aplicar_corrida dentro de un '
  'bloque que siempre revierte — nunca escribe en canonico de verdad. '
  '"conteos" y "proveedores_nuevos" son informativos, no se usan para '
  'decidir nada.';

commit;
