-- Casos límite de la aplicación de documentos libres — task 062 (migración 047).
--
-- 🛑 SOLO contra una base desechable (db/desechable.sh):
--
--   psql "postgres://postgres:desechable@localhost:55432/riberalta" \
--        -v ON_ERROR_STOP=1 -f db/pruebas/prueba_documentos_libres_bordes.sql
--
-- Necesita el montaje de aislamiento (proyecto San Jerónimo con FIXTURE-1/2,
-- "Proyecto Ajeno al Usuario" con AJENA-1 y la otra organización con OTRA-1).
-- Todo corre en UNA transacción que termina en ROLLBACK: no deja nada.
--
-- Qué fija: que `promover_corrida` / `simular_corrida` con un documento
--   - aplique completo o nada (una falla a la mitad no deja medio plan),
--   - no cruce proyectos ni organizaciones (unidad, cliente, partida, contrato),
--   - no se pueda aplicar dos veces ni con renglones sueltos,
--   - rechace campos y formatos que la pantalla no debería mandar,
--   - y que simular no escriba nada.
-- Los casos marcados "hallazgo" documentan lo que la base acepta sin
-- quejarse: no fallan la prueba, se reportan.

\set QUIET on
\pset tuples_only on
\pset format unaligned
begin;

create temp table t_resultados (n serial, ok boolean, descripcion text, hallazgo boolean default false);

create function pg_temp.chk(p_desc text, p_ok boolean) returns void language plpgsql as $$
begin
  insert into t_resultados (ok, descripcion) values (coalesce(p_ok, false), p_desc);
end $$;

create function pg_temp.hallazgo(p_desc text, p_error text) returns void language plpgsql as $$
begin
  insert into t_resultados (ok, descripcion, hallazgo) values (true, p_desc || ' → ' ||
    case when p_error is null then 'la base LO ACEPTA' else 'la base lo rechaza: ' || p_error end, true);
end $$;

-- Ids del montaje.
create temp table t_ids as
select
  (select id from canonico.proyectos where nombre = 'San Jeronimo')                 as sj,
  (select id from canonico.proyectos where nombre = 'Proyecto Ajeno al Usuario')    as ajeno,
  (select id from canonico.proyectos where nombre = 'Proyecto de Otra Desarrolladora') as otra,
  (select organizacion_id from canonico.proyectos where nombre = 'San Jeronimo')    as org,
  (select organizacion_id from canonico.proyectos where nombre = 'Proyecto de Otra Desarrolladora') as org_otra,
  (select id from canonico.unidades_venta where etiqueta = 'FIXTURE-1')             as u1,
  (select id from canonico.unidades_venta where etiqueta = 'FIXTURE-2')             as u2,
  (select id from canonico.unidades_venta where etiqueta = 'AJENA-1')               as ua,
  (select id from canonico.unidades_venta where etiqueta = 'OTRA-1')                as uo,
  '33333333-3333-3333-3333-333333333333'::uuid                                       as usuario;

-- Un documento libre + su corrida en revisión. Devuelve la corrida.
create function pg_temp.corrida(p_proyecto uuid) returns uuid language plpgsql as $$
declare v_doc uuid := gen_random_uuid(); v_corrida uuid; v_org uuid;
begin
  select organizacion_id into v_org from canonico.proyectos where id = p_proyecto;
  insert into ingesta.documentos (id, organizacion_id, proyecto_id, tipo, nombre_archivo, ruta_storage, bytes, metadata)
  values (v_doc, v_org, p_proyecto, 'pdf_contrato', 'bordes.pdf', p_proyecto || '/proyecto/' || v_doc || '.pdf', 100,
          '{"origen":"documento_libre","tipo_elegido":"venta"}');
  insert into ingesta.corridas (organizacion_id, proyecto_id, documento_id, estado, modo)
  values (v_org, p_proyecto, v_doc, 'en_revision', 'documento') returning id into v_corrida;
  return v_corrida;
end $$;

create function pg_temp.renglon(p_corrida uuid, p_fila int, p_destino text, p_propuesta jsonb,
                                p_bk text default null, p_estado text default 'aprobado') returns void
language plpgsql as $$
begin
  insert into ingesta.renglones (organizacion_id, proyecto_id, corrida_id, fila, crudo, propuesta, destino, business_key, estado)
  -- La app siempre manda llave de negocio (`plan:<unidad>:<n>`, `contrato:doc:<id>`).
  select c.organizacion_id, c.proyecto_id, c.id, p_fila, '{}', p_propuesta, p_destino,
         coalesce(p_bk, 'bordes:' || gen_random_uuid()), p_estado
    from ingesta.corridas c where c.id = p_corrida;
end $$;

create function pg_temp.pago(p_unidad uuid, p_n int, p_monto text, p_fecha text, p_cliente_id uuid default null)
returns jsonb language sql as $$
  select jsonb_build_object('unidadVentaId', p_unidad, 'clienteId', p_cliente_id,
    'clienteNombre', case when p_cliente_id is null then 'Comprador Bordes Uno' end,
    'concepto', 'mensualidad', 'numeroPago', p_n, 'monto', p_monto, 'fechaProgramada', p_fecha, 'pagina', 1);
$$;

create function pg_temp.vigentes(p_unidad uuid) returns int language sql as $$
  select count(*)::int from canonico.plan_pagos
   where unidad_venta_id = p_unidad and conocido_hasta is null and vigente_hasta is null;
$$;

-- Corre `promover_corrida` y devuelve el mensaje de error, o null si pasó.
create function pg_temp.error_al_promover(p_corrida uuid) returns text language plpgsql as $$
begin
  perform ingesta.promover_corrida(p_corrida, (select usuario from t_ids));
  return null;
exception when others then
  return sqlerrm;
end $$;

-- =============================================================================
-- 1. Camino feliz, simulación sin escritura y doble aplicación
-- =============================================================================
do $$
declare
  i t_ids; c uuid; antes_plan int; antes_estatus text; antes_terceros int; r jsonb; e text;
begin
  select * into i from t_ids;
  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.u1, 1, '100000.00', '2026-12-31'), 'plan:FIXTURE-1:1');
  perform pg_temp.renglon(c, 2, 'canonico.plan_pagos', pg_temp.pago(i.u1, 2, '100000.00', '2027-01-29'), 'plan:FIXTURE-1:2');
  perform pg_temp.renglon(c, 3, 'canonico.plan_pagos', pg_temp.pago(i.u1, 3, '800000.00', '2027-02-26'), 'plan:FIXTURE-1:3');
  perform pg_temp.renglon(c, 10000, 'canonico.unidades_venta',
    jsonb_build_object('unidadVentaId', i.u1, 'cambios', jsonb_build_object('estatus', 'vendida', 'fecha_venta', '2026-11-15')));

  antes_plan := pg_temp.vigentes(i.u1);
  select estatus::text into antes_estatus from canonico.unidades_venta where id = i.u1;
  select count(*) into antes_terceros from canonico.terceros where organizacion_id = i.org;

  r := ingesta.simular_corrida(c, i.usuario);
  perform pg_temp.chk('simular: cuenta 3 pagos y 1 ficha', (r -> 'conteos' ->> 'plan_pagos') = '3' and (r -> 'conteos' ->> 'unidades_venta') = '1');
  perform pg_temp.chk('simular: el plan nuevo suma 1,000,000.00 y cuadra con el precio de lista',
    (r -> 'planes_nuevos' -> 0 ->> 'total') = '1000000.00' and (r -> 'planes_nuevos' -> 0 ->> 'cuadra')::boolean);
  perform pg_temp.chk('simular: no escribe plan, ficha ni terceros',
    pg_temp.vigentes(i.u1) = antes_plan
    and (select estatus::text from canonico.unidades_venta where id = i.u1) = antes_estatus
    and (select count(*) from canonico.terceros where organizacion_id = i.org) = antes_terceros);
  perform pg_temp.chk('simular: la corrida sigue en revisión y los renglones aprobados',
    (select estado::text from ingesta.corridas where id = c) = 'en_revision'
    and not exists (select 1 from ingesta.renglones where corrida_id = c and estado <> 'aprobado'));

  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('promover: aplica sin error (' || coalesce(e, 'ok') || ')', e is null);
  perform pg_temp.chk('promover: la unidad queda con 3 pagos vigentes', pg_temp.vigentes(i.u1) = 3);
  perform pg_temp.chk('promover: la ficha cambia a vendida con fecha 2026-11-15',
    (select estatus::text = 'vendida' and fecha_venta = '2026-11-15' from canonico.unidades_venta where id = i.u1));
  perform pg_temp.chk('promover: corrida promovida y los 4 renglones promovidos',
    (select estado::text from ingesta.corridas where id = c) = 'promovida'
    and (select count(*) from ingesta.renglones where corrida_id = c and estado = 'promovido') = 4);

  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 promover dos veces la misma corrida: rechazado', e like '%solo se promueve desde en_revision%');
  perform pg_temp.chk('🚨 y no duplica pagos', pg_temp.vigentes(i.u1) = 3);
  begin
    perform ingesta.simular_corrida(c, i.usuario);
    perform pg_temp.chk('🚨 simular una corrida ya promovida: rechazado', false);
  exception when others then
    perform pg_temp.chk('🚨 simular una corrida ya promovida: rechazado', sqlerrm like '%solo se promueve desde en_revision%');
  end;
end $$;

-- =============================================================================
-- 2. Un segundo contrato para la misma unidad cierra el plan anterior, no lo borra
-- =============================================================================
do $$
declare i t_ids; c uuid; e text; cerrados_antes int; total_antes int;
begin
  select * into i from t_ids;
  select count(*) filter (where conocido_hasta is not null), count(*) into cerrados_antes, total_antes
    from canonico.plan_pagos where unidad_venta_id = i.u1;
  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.u1, 1, '500000.00', '2027-03-31'), 'plan:FIXTURE-1:1');
  perform pg_temp.renglon(c, 2, 'canonico.plan_pagos', pg_temp.pago(i.u1, 2, '500000.00', '2027-04-30'), 'plan:FIXTURE-1:2');
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('reemplazo: aplica (' || coalesce(e, 'ok') || ')', e is null);
  perform pg_temp.chk('reemplazo: quedan solo los 2 pagos nuevos vigentes', pg_temp.vigentes(i.u1) = 2);
  perform pg_temp.chk('reemplazo: los 3 anteriores se cierran, ninguno se borra',
    (select count(*) from canonico.plan_pagos where unidad_venta_id = i.u1) = total_antes + 2
    and (select count(*) filter (where conocido_hasta is not null) from canonico.plan_pagos where unidad_venta_id = i.u1) = cerrados_antes + 3);
end $$;

-- =============================================================================
-- 3. Renglones sueltos: propuesto, descartado o corregido uno por uno
-- =============================================================================
do $$
declare i t_ids; c uuid; e text; antes int;
begin
  select * into i from t_ids;
  antes := pg_temp.vigentes(i.u2);

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.u2, 1, '100.00', '2027-01-29'));
  perform pg_temp.renglon(c, 2, 'canonico.plan_pagos', pg_temp.pago(i.u2, 2, '100.00', '2027-02-26'), null, 'propuesto');
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 un renglón sin revisar bloquea la aplicación', e like '%sin revisar%');

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.u2, 1, '100.00', '2027-01-29'));
  perform pg_temp.renglon(c, 2, 'canonico.plan_pagos', pg_temp.pago(i.u2, 2, '100.00', '2027-02-26'), null, 'descartado');
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 un pago descartado suelto: el documento no se aplica a medias', e like '%se aplica completo%');

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.u2, 1, '100.00', '2027-01-29'), null, 'corregido');
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 un renglón corregido uno por uno: rechazado', e like '%se aplica completo%');

  perform pg_temp.chk('🚨 ninguno de los tres tocó el plan de FIXTURE-2', pg_temp.vigentes(i.u2) = antes);
end $$;

-- =============================================================================
-- 4. Fronteras: unidad, cliente, partida y contrato de otro lado
-- =============================================================================
do $$
declare i t_ids; c uuid; e text; antes_u2 int; antes_ua int; cliente_otra uuid; partida_otra uuid;
begin
  select * into i from t_ids;
  antes_u2 := pg_temp.vigentes(i.u2);
  antes_ua := pg_temp.vigentes(i.ua);

  -- Primer renglón válido, segundo de otra unidad: nada debe quedar.
  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.u2, 1, '100.00', '2027-01-29'));
  perform pg_temp.renglon(c, 2, 'canonico.plan_pagos', pg_temp.pago(i.ua, 2, '100.00', '2027-02-26'));
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 unidad de otro proyecto de la misma organización: rechazada', e like '%no es de este proyecto%');
  perform pg_temp.chk('🚨 todo o nada: el primer renglón válido tampoco quedó (FIXTURE-2 intacta, plan vigente sin cerrar)',
    pg_temp.vigentes(i.u2) = antes_u2 and pg_temp.vigentes(i.ua) = antes_ua
    and (select estado::text from ingesta.corridas where id = c) = 'en_revision');

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.uo, 1, '100.00', '2027-01-29'));
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 unidad de otra organización: rechazada', e like '%no es de este proyecto%');

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 10000, 'canonico.unidades_venta',
    jsonb_build_object('unidadVentaId', i.ua, 'cambios', jsonb_build_object('estatus', 'vendida')));
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 cambiar la ficha de una unidad de otro proyecto: rechazado', e like '%no es de este proyecto%');

  insert into canonico.terceros (organizacion_id, nombre) values (i.org_otra, 'Cliente De La Otra') returning id into cliente_otra;
  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.u2, 1, '100.00', '2027-01-29', cliente_otra));
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 cliente (tercero) de otra organización: rechazado', e like '%no es de esta organización%');

  insert into canonico.partidas (organizacion_id, nombre, codigo, naturaleza)
    select i.org_otra, 'Partida De La Otra', 'OTRA-P', naturaleza from canonico.partidas where organizacion_id = i.org limit 1
    returning id into partida_otra;
  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.contratos_obra', jsonb_build_object(
    'partidaId', partida_otra, 'contratistaNombre', 'Constructora Bordes', 'montoContratado', '1000.00'));
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 partida de otra organización en un contrato de obra: rechazada', e like '%no es de esta organización%');
end $$;

-- =============================================================================
-- 5. Contratos de obra: reemplazo, reemplazo doble y contrato de otro proyecto
-- =============================================================================
do $$
declare i t_ids; c uuid; e text; partida uuid; c1 uuid; c2 uuid; ajeno uuid; tercero uuid;
begin
  select * into i from t_ids;
  select id into partida from canonico.partidas where organizacion_id = i.org order by codigo limit 1;

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.contratos_obra', jsonb_build_object(
    'partidaId', partida, 'contratistaNombre', 'Constructora Bordes', 'montoContratado', '1000000.00',
    'anticipoPct', '30', 'retencionPct', '5', 'fechaFirma', '2026-11-01'), 'contrato:doc:bordes-1');
  e := pg_temp.error_al_promover(c);
  select id into c1 from canonico.contratos_obra where business_key = 'contrato:doc:bordes-1' and conocido_hasta is null;
  perform pg_temp.chk('obra: contrato nuevo aplicado (' || coalesce(e, 'ok') || ')', e is null and c1 is not null);

  -- Un gasto vigente ligado a c1 para ver que se religa.
  select tercero_id into tercero from canonico.contratos_obra where id = c1;
  insert into canonico.gastos (organizacion_id, proyecto_id, partida_id, beneficiario_id, concepto, monto, fecha, origen, business_key, contrato_id)
  values (i.org, i.sj, partida, tercero, 'Estimación 1 bordes', 300000, '2026-11-20', 'manual', 'gasto:bordes:1', c1);

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.contratos_obra', jsonb_build_object(
    'partidaId', partida, 'contratistaNombre', 'Constructora Bordes', 'montoContratado', '1200000.00',
    'reemplazaA', c1), 'contrato:doc:bordes-1');
  e := pg_temp.error_al_promover(c);
  select id into c2 from canonico.contratos_obra where business_key = 'contrato:doc:bordes-1' and conocido_hasta is null;
  perform pg_temp.chk('obra: el convenio reemplaza al contrato (' || coalesce(e, 'ok') || ')', e is null and c2 is not null and c2 <> c1);
  perform pg_temp.chk('obra: el contrato anterior queda cerrado, no borrado',
    (select conocido_hasta is not null from canonico.contratos_obra where id = c1));
  perform pg_temp.chk('obra: el gasto vigente se religa al contrato nuevo',
    (select contrato_id from canonico.gastos where business_key = 'gasto:bordes:1' and conocido_hasta is null) = c2);

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.contratos_obra', jsonb_build_object(
    'partidaId', partida, 'contratistaNombre', 'Constructora Bordes', 'montoContratado', '999.00',
    'reemplazaA', c1), 'contrato:doc:bordes-1');
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 reemplazar un contrato ya cerrado (dos pestañas abiertas): rechazado', e like '%no está vigente%');
  perform pg_temp.chk('🚨 y el vigente sigue siendo el del convenio',
    (select id from canonico.contratos_obra where business_key = 'contrato:doc:bordes-1' and conocido_hasta is null) = c2);

  insert into canonico.contratos_obra (organizacion_id, proyecto_id, tercero_id, partida_id, monto_contratado, origen, business_key)
  values (i.org, i.ajeno, tercero, partida, 50000, 'manual', 'contrato:ajeno:bordes') returning id into ajeno;
  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.contratos_obra', jsonb_build_object(
    'partidaId', partida, 'contratistaNombre', 'Constructora Bordes', 'montoContratado', '1.00',
    'reemplazaA', ajeno), 'contrato:ajeno:bordes');
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 reemplazar un contrato de otro proyecto: rechazado', e like '%no está vigente en este proyecto%');
  perform pg_temp.chk('🚨 y el contrato del otro proyecto sigue vigente',
    (select conocido_hasta is null from canonico.contratos_obra where id = ajeno));

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.contratos_obra', jsonb_build_object(
    'partidaId', partida, 'contratistaNombre', '', 'montoContratado', '1.00'));
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 contrato sin contratista: rechazado', e like '%no trae contratista%');
end $$;

-- =============================================================================
-- 6. Ficha de la unidad: campos y formatos que la pantalla no manda
-- =============================================================================
do $$
declare i t_ids; c uuid; e text; proyecto_antes uuid;
begin
  select * into i from t_ids;
  select proyecto_id into proyecto_antes from canonico.unidades_venta where id = i.u2;

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 10000, 'canonico.unidades_venta',
    jsonb_build_object('unidadVentaId', i.u2, 'cambios', jsonb_build_object('estatus', 'vendida', 'proyecto_id', i.otra)));
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 un campo fuera de la lista (proyecto_id) en la ficha: rechazado', e like '%no se cambia desde un documento%');
  perform pg_temp.chk('🚨 y la unidad no se movió de proyecto ni cambió de estatus',
    (select proyecto_id = proyecto_antes and estatus::text = 'disponible' from canonico.unidades_venta where id = i.u2));

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 10000, 'canonico.unidades_venta',
    jsonb_build_object('unidadVentaId', i.u2, 'cambios', jsonb_build_object('fecha_venta', '03/04/2026')));
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 fecha_venta en formato dd/mm/aaaa: rechazada', e like '%no es AAAA-MM-DD%');

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 10000, 'canonico.unidades_venta',
    jsonb_build_object('unidadVentaId', i.u2, 'cambios', jsonb_build_object('estatus', 'regalada')));
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 estatus que no existe: rechazado (' || coalesce(e, 'pasó') || ')', e like '%estatus_venta%');

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.u2, 1, '100.00', '2026-02-30'));
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 fecha programada imposible (30 de febrero): truena (' || coalesce(e, 'pasó') || ')', e like '%out of range%');

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos',
    pg_temp.pago(i.u2, 1, '100.00', '2027-01-29') - 'monto');
  e := pg_temp.error_al_promover(c);
  perform pg_temp.chk('🚨 pago sin monto: truena (' || coalesce(e, 'pasó') || ')', e like '%"monto"%not-null%');
end $$;

-- =============================================================================
-- 7. Hallazgos: lo que la base acepta sin quejarse (el filtro está en la app)
-- =============================================================================
do $$
declare i t_ids; c uuid; e text; partida uuid;
begin
  select * into i from t_ids;
  select id into partida from canonico.partidas where organizacion_id = i.org order by codigo limit 1;

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.u2, 1, '0.00', '2027-01-29'));
  perform pg_temp.hallazgo('pago de $0.00 en el plan', pg_temp.error_al_promover(c));

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.plan_pagos', pg_temp.pago(i.u2, 1, '-5000.00', '2027-01-29'));
  perform pg_temp.hallazgo('pago negativo en el plan', pg_temp.error_al_promover(c));

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.contratos_obra', jsonb_build_object(
    'partidaId', partida, 'contratistaNombre', 'Constructora Porcentajes', 'montoContratado', '1000.00',
    'anticipoPct', '150', 'retencionPct', '120'));
  perform pg_temp.hallazgo('contrato de obra con anticipo 150 % y retención 120 %', pg_temp.error_al_promover(c));

  c := pg_temp.corrida(i.sj);
  perform pg_temp.renglon(c, 1, 'canonico.contratos_obra', jsonb_build_object(
    'partidaId', partida, 'contratistaNombre', 'Constructora Fechas', 'montoContratado', '1000.00',
    'fechaInicio', '2027-06-01', 'fechaFinPactada', '2026-01-01'));
  perform pg_temp.hallazgo('contrato que termina antes de empezar', pg_temp.error_al_promover(c));
end $$;

-- =============================================================================
-- Resultado
-- =============================================================================
select case when hallazgo then '  ⚠ ' when ok then '  ✓ ' else '  ✗ ' end || descripcion
  from t_resultados order by n;
select '';
select case
  when count(*) filter (where not ok) = 0
    then '  Casos límite de documentos: ' || count(*) filter (where not hallazgo) || ' pasan, '
         || count(*) filter (where hallazgo) || ' hallazgo(s).'
  else '  ' || count(*) filter (where not ok) || ' FALLA(S) en casos límite de documentos.'
end
from t_resultados;

rollback;
