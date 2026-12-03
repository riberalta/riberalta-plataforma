-- =============================================================================
-- Rollback de 033 · Recrea los seis terceros duplicados y devuelve los FK
-- =============================================================================
-- No es un rollback genérico ("deshacer cualquier fusión futura") — es
-- imposible sin guardar antes un log de qué se fusionó. Es el reverso EXACTO
-- de esta migración concreta: los ids, la organización y los `business_key`
-- de las filas movidas quedan documentados aquí mismo, capturados de
-- producción el 5-sep-2026 antes de escribir la migración (task 032 §1.3).
--
-- Las otras ocho tablas (`plan_pagos`, `gastos`, `pagos_recibidos`,
-- `traspasos_internos`, `inversionistas`, `unidades_venta`, `contratos_obra`,
-- `prestamos`) no tenían ninguna fila para estos seis duplicados al momento
-- de escribir la 033 (verificado), así que no hay nada que revertir ahí.
--
-- ⚠️ Como todo rollback de este repo: `IF EXISTS`, y esto pierde el estado
-- SIGUIENTE a la fusión — si algo escribió una fila nueva contra el tercero
-- oficial usando exactamente uno de estos `business_key` después de fusionar
-- (no debería pasar, `business_key` es único por proyecto), ese dato no se
-- reconstruye. En una desechable no importa; en producción, respaldo antes.
-- =============================================================================

begin;

do $$
declare
  v_organizacion_id uuid := 'e688093c-0a6b-5099-a905-0337430867de';
  r                  record;
begin
  -- (nombre, id, es_socio, creado_en, oficial_id, business_keys[] de
  -- movimientos_capital a devolver)
  for r in
    select * from (values
      ('Desarrolladora AHE',
       'c38c1531-96d6-530c-9bae-20c5546e43ba'::uuid,
       'ac1b352d-dccb-5eb7-b963-74756d7eea6d'::uuid,
       array['egresos:500','egresos:501','egresos:504','egresos:505']),
      ('Josef Schatz',
       'd5085d86-14f0-56dd-a0fb-79130c1d6edf'::uuid,
       'a3de6b15-b19c-58ca-adfb-0d5232375bad'::uuid,
       array['egresos:457']),
      ('Carlos Schatz',
       'b55ee8cf-2c3f-5aec-ab32-a835901aca8b'::uuid,
       '48c083c9-3e68-5323-a661-5da706355ca5'::uuid,
       array['egresos:455']),
      ('Marcos Schatz',
       'd141e342-9e8a-5d5e-90f8-3ae73854c31a'::uuid,
       '56ea37b9-3b13-5d63-becf-7ef5d1115def'::uuid,
       array['egresos:454']),
      ('Edher Acevedo',
       '559c62ad-d500-5c5b-95da-04bc1d9c04cb'::uuid,
       '591463ee-71a2-5cb8-8414-393ff9eff9d9'::uuid,
       array['egresos:469']),
      ('Santiago de la Selva',
       '1690ed7a-e22e-50fd-8805-dbe5f68dd22b'::uuid,
       'cbb809ea-923b-5d8a-b1e5-43156fe84faa'::uuid,
       array['egresos:420','egresos:446'])
    ) as pares(nombre, duplicado_id, oficial_id, business_keys)
  loop
    insert into canonico.terceros (id, organizacion_id, nombre, es_socio, creado_en, actualizado_en)
    values (r.duplicado_id, v_organizacion_id, r.nombre, true,
            '2026-08-04 21:25:22.004618+00'::timestamptz,
            '2026-08-04 21:25:22.004618+00'::timestamptz)
    on conflict (id) do nothing;

    update canonico.movimientos_capital
    set tercero_id = r.duplicado_id
    where tercero_id = r.oficial_id
      and business_key = any (r.business_keys);
  end loop;
end $$;

commit;
