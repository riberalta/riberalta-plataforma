-- Prueba semántica de la migración 052 — D4 (financiamiento no resta del P&L
-- proyectado) y `forma_pago` en la trazabilidad de cobranza. Task 066, Fase 3.
--
-- 🛑 SOLO contra una base desechable con la serie 001-052 aplicada:
--
--   docker exec -i riberalta-desechable psql -U postgres -d riberalta -v ON_ERROR_STOP=1 \
--     < db/pruebas/prueba_052_financiamiento.sql
--
-- Crea su propia organización y tres proyectos sintéticos. UNA transacción que
-- termina en ROLLBACK (y cualquier `raise exception` la aborta): no deja nada.
--
-- Todos con 2 unidades de 500 (valor_total 1000), 1 vendida y 1 disponible.
--   F  presupuesto: costo_duro 300, costo_blando 100, financiamiento 200, otro 50
--   G  (control, sin financiamiento) costo_duro 300, costo_blando 100, otro 50
--   H  presupuesto SOLO de financiamiento (200)
begin;

create function pg_temp.eq(p_desc text, p_obtenido numeric, p_esperado numeric) returns void language plpgsql as $$
begin
  if p_obtenido is distinct from p_esperado then
    raise exception 'FALLA: % — esperado %, obtenido %', p_desc, p_esperado, p_obtenido;
  end if;
  raise notice 'ok: %', p_desc;
end $$;

create temp table t as
select gen_random_uuid() as org, gen_random_uuid() as f, gen_random_uuid() as g, gen_random_uuid() as h;

insert into canonico.organizaciones (id, nombre, slug) select org, 'Prueba 052', 'prueba-052' from t;
insert into canonico.proyectos (id, organizacion_id, nombre, slug)
  select f, org, 'F 052', 'f-052' from t union all
  select g, org, 'G 052', 'g-052' from t union all
  select h, org, 'H 052', 'h-052' from t;

insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, precio_lista, estatus)
select t.org, x.proy, x.etiqueta, 500, x.estatus::canonico.estatus_venta
from t cross join lateral (values
  (t.f, 'F1', 'vendida'), (t.f, 'F2', 'disponible'),
  (t.g, 'G1', 'vendida'), (t.g, 'G2', 'disponible'),
  (t.h, 'H1', 'vendida'), (t.h, 'H2', 'disponible')) as x(proy, etiqueta, estatus);

insert into canonico.partidas (organizacion_id, codigo, nombre, naturaleza, ambito)
select (select org from t), clave, nombre, naturaleza::canonico.naturaleza_partida, 'registro'
from (values
  ('p052_duro',   'P052 duro',           'costo_duro'),
  ('p052_blando', 'P052 blando',         'costo_blando'),
  ('p052_fin',    'P052 financiamiento', 'financiamiento'),
  ('p052_otro',   'P052 otro',           'otro')) as n(clave, nombre, naturaleza);

-- (proyecto, partida, monto): F lleva las cuatro, G sin financiamiento, H solo financiamiento.
insert into canonico.presupuesto (organizacion_id, proyecto_id, partida_id, monto, origen, business_key)
select (select org from t), x.proy, pa.id, x.monto, 'manual', 'p052-' || x.proy || '-' || x.clave
from t
cross join lateral (values
  (t.f, 'p052_duro', 300::numeric), (t.f, 'p052_blando', 100), (t.f, 'p052_fin', 200), (t.f, 'p052_otro', 50),
  (t.g, 'p052_duro', 300),          (t.g, 'p052_blando', 100),                        (t.g, 'p052_otro', 50),
  (t.h, 'p052_fin', 200)) as x(proy, clave, monto)
join canonico.partidas pa on pa.organizacion_id = t.org and pa.codigo = x.clave;

-- ---------------------------------------------------------------------------
-- F: con financiamiento — NO resta; `otro` sí resta
-- ---------------------------------------------------------------------------
select pg_temp.eq('F costo_total = 450 (sin los 200 de financiamiento)', (select costo_total from lectura.v_resumen_proyecto where proyecto_id = (select f from t)), 450);
select pg_temp.eq('F utilidad_proyectada = 1000 − 450', (select utilidad_proyectada from lectura.v_resumen_proyecto where proyecto_id = (select f from t)), 550);
select pg_temp.eq('F margen_proyectado_pct = 55', (select margen_proyectado_pct from lectura.v_resumen_proyecto where proyecto_id = (select f from t)), 55);
select pg_temp.eq('F margen_sobre_obra_pct = 550 / 300', (select margen_sobre_obra_pct from lectura.v_resumen_proyecto where proyecto_id = (select f from t)), 183.33);
select pg_temp.eq('F unidades_break_even = ceil(450 / 500)', (select unidades_break_even from lectura.v_resumen_proyecto where proyecto_id = (select f from t)), 1);
select pg_temp.eq('F faltan_para_break_even = 1 − 1 vendida', (select faltan_para_break_even from lectura.v_resumen_proyecto where proyecto_id = (select f from t)), 0);
select pg_temp.eq('F presupuestado_obra no cambia (300)', (select presupuestado_obra from lectura.v_resumen_proyecto where proyecto_id = (select f from t)), 300);
select pg_temp.eq('F precio_promedio_unidad no cambia (1000 / 2)', (select precio_promedio_unidad from lectura.v_resumen_proyecto where proyecto_id = (select f from t)), 500);

-- ---------------------------------------------------------------------------
-- G: el control, sin financiamiento — las cifras de siempre (valor − presupuesto)
-- ---------------------------------------------------------------------------
select pg_temp.eq('G costo_total = 450', (select costo_total from lectura.v_resumen_proyecto where proyecto_id = (select g from t)), 450);
select pg_temp.eq('G utilidad_proyectada = 1000 − 450', (select utilidad_proyectada from lectura.v_resumen_proyecto where proyecto_id = (select g from t)), 550);
select pg_temp.eq('G margen_proyectado_pct = 55', (select margen_proyectado_pct from lectura.v_resumen_proyecto where proyecto_id = (select g from t)), 55);
select pg_temp.eq('G margen_sobre_obra_pct = 183.33', (select margen_sobre_obra_pct from lectura.v_resumen_proyecto where proyecto_id = (select g from t)), 183.33);
select pg_temp.eq('G unidades_break_even = 1', (select unidades_break_even from lectura.v_resumen_proyecto where proyecto_id = (select g from t)), 1);

-- ---------------------------------------------------------------------------
-- H: presupuesto solo de financiamiento — nada resta (utilidad = valor)
-- ---------------------------------------------------------------------------
select pg_temp.eq('H costo_total = 0', (select costo_total from lectura.v_resumen_proyecto where proyecto_id = (select h from t)), 0);
select pg_temp.eq('H utilidad_proyectada = 1000', (select utilidad_proyectada from lectura.v_resumen_proyecto where proyecto_id = (select h from t)), 1000);
select pg_temp.eq('H margen_proyectado_pct = 100', (select margen_proyectado_pct from lectura.v_resumen_proyecto where proyecto_id = (select h from t)), 100);

-- ---------------------------------------------------------------------------
-- I: financiamiento NEGATIVO (una devolución del principal) — tampoco entra al P&L,
--    ni cae a la rama sin presupuesto (v_pyl): el proyecto sí tiene baseline.
-- ---------------------------------------------------------------------------
create temp table ti as select gen_random_uuid() as i;
insert into canonico.proyectos (id, organizacion_id, nombre, slug)
  select i, (select org from t), 'I 052', 'i-052' from ti;
insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, precio_lista, estatus)
  select (select org from t), i, x.e, 500, x.s::canonico.estatus_venta from ti
  cross join (values ('I1', 'vendida'), ('I2', 'disponible')) as x(e, s);
insert into canonico.presupuesto (organizacion_id, proyecto_id, partida_id, monto, origen, business_key)
select (select org from t), (select i from ti), pa.id, x.monto, 'manual', 'p052-i-' || x.clave
from (values ('p052_duro', 300::numeric), ('p052_fin', -50::numeric)) as x(clave, monto)
join canonico.partidas pa on pa.organizacion_id = (select org from t) and pa.codigo = x.clave;

select pg_temp.eq('I costo_total = 300 (con total 250 > 0, el financiamiento negativo no entra a presupuestado_pl)', (select costo_total from lectura.v_resumen_proyecto where proyecto_id = (select i from ti)), 300);
select pg_temp.eq('I utilidad_proyectada = 1000 − 300', (select utilidad_proyectada from lectura.v_resumen_proyecto where proyecto_id = (select i from ti)), 700);
select pg_temp.eq('I hay_baseline = true (total 250 > 0: usa el presupuesto, no v_pyl)', (select hay_baseline::int from lectura.v_resumen_proyecto where proyecto_id = (select i from ti)), 1);

-- ---------------------------------------------------------------------------
-- J: borde del criterio "hay presupuesto" (presupuestado_total > 0, el de la 041):
--    costo_duro 100 y financiamiento −200 → total −100. Aunque presupuestado_pl = 100,
--    el proyecto cae a lo REAL (v_pyl) y no usa el presupuesto. Comportamiento
--    documentado, no deseado como regla: cambiar el criterio movería proyectos existentes.
-- ---------------------------------------------------------------------------
create temp table tj as select gen_random_uuid() as j;
insert into canonico.proyectos (id, organizacion_id, nombre, slug)
  select j, (select org from t), 'J 052', 'j-052' from tj;
insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, precio_lista, estatus)
  select (select org from t), j, 'J1', 500, 'vendida' from tj;
insert into canonico.presupuesto (organizacion_id, proyecto_id, partida_id, monto, origen, business_key)
select (select org from t), (select j from tj), pa.id, x.monto, 'manual', 'p052-j-' || x.clave
from (values ('p052_duro', 100::numeric), ('p052_fin', -200::numeric)) as x(clave, monto)
join canonico.partidas pa on pa.organizacion_id = (select org from t) and pa.codigo = x.clave;

-- (`hay_baseline` vale true aquí —es bool_or de partidas > 0— aunque la rama use lo real: incoherencia previa de la 041, no de la 052.)
select pg_temp.eq('J total <= 0 con pl > 0: costo_total = egresos reales de v_pyl (0), no el presupuesto de 100',
  (select (costo_total = (select egresos_totales from lectura.v_pyl where proyecto_id = (select j from tj)) and costo_total = 0)::int
     from lectura.v_resumen_proyecto where proyecto_id = (select j from tj)), 1);

-- ---------------------------------------------------------------------------
-- v_trazabilidad_cobranza.forma_pago (al final) distingue caja de especie
-- ---------------------------------------------------------------------------
insert into canonico.pagos_recibidos (organizacion_id, proyecto_id, unidad_venta_id, monto, fecha_recibido, forma_pago, business_key)
select (select org from t), (select f from t), uv.id, x.monto, current_date, x.forma, 'p052-' || x.forma
from canonico.unidades_venta uv
cross join (values (400::numeric, 'transferencia'), (100::numeric, 'especie')) as x(monto, forma)
where uv.proyecto_id = (select f from t) and uv.etiqueta = 'F1';

select pg_temp.eq('v_trazabilidad_cobranza: 2 pagos del proyecto F', (select count(*) from lectura.v_trazabilidad_cobranza where proyecto_id = (select f from t)), 2);
select pg_temp.eq('v_trazabilidad_cobranza: el pago en especie dice especie', (select count(*) from lectura.v_trazabilidad_cobranza where proyecto_id = (select f from t) and forma_pago = 'especie'), 1);
select pg_temp.eq('v_trazabilidad_cobranza: el de caja dice transferencia', (select count(*) from lectura.v_trazabilidad_cobranza where proyecto_id = (select f from t) and forma_pago = 'transferencia'), 1);
select pg_temp.eq('v_trazabilidad_cobranza: forma_pago es la última columna',
  (select count(*) from information_schema.columns
    where table_schema = 'lectura' and table_name = 'v_trazabilidad_cobranza' and column_name = 'forma_pago'
      and ordinal_position = (select max(ordinal_position) from information_schema.columns where table_schema = 'lectura' and table_name = 'v_trazabilidad_cobranza')), 1);

\echo 'prueba_052_financiamiento: todo coincide (se deshace con ROLLBACK)'
rollback;
