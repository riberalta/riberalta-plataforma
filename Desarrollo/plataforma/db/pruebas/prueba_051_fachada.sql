-- Prueba semántica de la migración 051 — fachada por proyecto. Task 066, Fase 4.
--
-- 🛑 SOLO contra una base desechable con la serie 001-052 aplicada:
--
--   docker exec -i riberalta-desechable psql -U postgres -d riberalta -v ON_ERROR_STOP=1 \
--     < db/pruebas/prueba_051_fachada.sql
--
-- Crea su propia organización y un proyecto sintético. UNA transacción que
-- termina en ROLLBACK (y cualquier `raise exception` la aborta): no deja nada.
--
-- Unidades del proyecto F (precios inventados):
--   F1  vendida,    precio 1000, caja 250 + especie 50   -> pct_cobrado 30.00
--   F2  disponible, precio 800,  sin pagos               -> pct_cobrado 0.00
--   F3  disponible, SIN precio, un pago de 10            -> pct_cobrado NULL
--   F4  vendida,    precio 500,  sobrepago de 600        -> pct_cobrado 120.00 (no se trunca)
--   F5  vendida,    precio 400, fachada_clave 'X-5'      -> clave = 'X-5'
--   F6  vendida,    precio 300, fusionada (2 componentes) -> m2 = suma de los dos
-- F1 trae dos componentes con interior 70 / exterior 12.5 y 5 / 0 (el segundo con nulo = 0).
begin;

create function pg_temp.eq(p_desc text, p_obtenido numeric, p_esperado numeric) returns void language plpgsql as $$
begin
  if p_obtenido is distinct from p_esperado then
    raise exception 'FALLA: % — esperado %, obtenido %', p_desc, p_esperado, p_obtenido;
  end if;
  raise notice 'ok: %', p_desc;
end $$;

create function pg_temp.eqt(p_desc text, p_obtenido text, p_esperado text) returns void language plpgsql as $$
begin
  if p_obtenido is distinct from p_esperado then
    raise exception 'FALLA: % — esperado %, obtenido %', p_desc, p_esperado, p_obtenido;
  end if;
  raise notice 'ok: %', p_desc;
end $$;

create temp table t as
select gen_random_uuid() as org, gen_random_uuid() as f, gen_random_uuid() as g;

insert into canonico.organizaciones (id, nombre, slug) select org, 'Prueba 051', 'prueba-051' from t;
insert into canonico.proyectos (id, organizacion_id, nombre, slug)
  select f, org, 'F 051', 'f-051' from t union all
  select g, org, 'G 051', 'g-051' from t;

create temp table u (clave text primary key, id uuid, proy uuid);

with n(clave, proy, precio, estatus, fclave) as (
  select 'F1', f, 1000::numeric, 'vendida',     null::text from t union all
  select 'F2', f,  800,          'disponible',  null       from t union all
  select 'F3', f, null,          'disponible',  null       from t union all
  select 'F4', f,  500,          'vendida',     null       from t union all
  select 'F5', f,  400,          'vendida',     'X-5'      from t union all
  select 'F6', f,  300,          'vendida',     null       from t union all
  select 'G1', g,  100,          'disponible',  'X-5'      from t   -- misma clave que F5, OTRO proyecto: permitido
), ins as (
  insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, precio_lista, estatus, fachada_clave)
  select (select org from t), n.proy, n.clave, n.precio, n.estatus::canonico.estatus_venta, n.fclave from n
  returning id, etiqueta
)
insert into u select n.clave, ins.id, n.proy from n join ins on ins.etiqueta = n.clave;

insert into canonico.pagos_recibidos
  (organizacion_id, proyecto_id, unidad_venta_id, monto, fecha_recibido, forma_pago, business_key)
select (select org from t), u.proy, u.id, x.monto, current_date, x.forma, 'p051-' || x.clave || '-' || x.forma
from (values
  ('F1', 250, 'transferencia'),
  ('F1',  50, 'especie'),
  ('F3',  10, 'transferencia'),
  ('F4', 600, 'transferencia')
) as x(clave, monto, forma)
join u on u.clave = x.clave;

-- Componentes físicos: F1 con dos (el segundo con m2_exterior nulo), F6 con dos.
create temp table fis (clave text, etiqueta text, int_ numeric, ext_ numeric);
insert into fis values
  ('F1', 'F1-a', 70, 12.5), ('F1', 'F1-b', 5, null),
  ('F6', 'F6-a', 40, 8),    ('F6', 'F6-b', 40, 8);
with ins as (
  insert into canonico.unidades (organizacion_id, proyecto_id, etiqueta, m2_interior, m2_exterior)
  select (select org from t), (select f from t), etiqueta, int_, ext_ from fis
  returning id, etiqueta
)
insert into canonico.unidad_venta_componente (unidad_venta_id, unidad_id)
select u.id, ins.id from fis join ins on ins.etiqueta = fis.etiqueta join u on u.clave = fis.clave;

-- ---------------------------------------------------------------------------
-- La vista: una fila por unidad de venta del proyecto
-- ---------------------------------------------------------------------------
select pg_temp.eq('F tiene 6 filas', (select count(*) from lectura.v_fachada_unidades where proyecto_id = (select f from t)), 6);
select pg_temp.eq('G tiene 1 fila', (select count(*) from lectura.v_fachada_unidades where proyecto_id = (select g from t)), 1);

-- pct_cobrado: caja + especie sobre el precio, calculado en la vista
select pg_temp.eq('F1 pct_cobrado = (250 + 50) / 1000', (select pct_cobrado from lectura.v_fachada_unidades where etiqueta = 'F1' and proyecto_id = (select f from t)), 30.00);
select pg_temp.eq('F1 cobrado es solo caja (250)', (select cobrado from lectura.v_fachada_unidades where etiqueta = 'F1' and proyecto_id = (select f from t)), 250);
select pg_temp.eq('F1 cobrado_especie = 50', (select cobrado_especie from lectura.v_fachada_unidades where etiqueta = 'F1' and proyecto_id = (select f from t)), 50);
select pg_temp.eq('F1 por_cobrar = 1000 − 250 − 50', (select por_cobrar from lectura.v_fachada_unidades where etiqueta = 'F1' and proyecto_id = (select f from t)), 700);
select pg_temp.eq('F2 sin pagos: pct_cobrado = 0 (no nulo)', (select pct_cobrado from lectura.v_fachada_unidades where etiqueta = 'F2' and proyecto_id = (select f from t)), 0);
select pg_temp.eq('F3 sin precio: pct_cobrado NULO (no cero)', (select coalesce(pct_cobrado, -1) from lectura.v_fachada_unidades where etiqueta = 'F3' and proyecto_id = (select f from t)), -1);
select pg_temp.eq('F4 sobrepago: pct_cobrado = 120 (no se trunca)', (select pct_cobrado from lectura.v_fachada_unidades where etiqueta = 'F4' and proyecto_id = (select f from t)), 120.00);
select pg_temp.eq('la vista coincide con v_cobranza_unidad.avance_pct en todas las unidades',
  (select count(*) from lectura.v_fachada_unidades v join lectura.v_cobranza_unidad c using (unidad_venta_id)
    where v.proyecto_id = (select f from t) and v.pct_cobrado is distinct from c.avance_pct), 0);

-- clave
select pg_temp.eqt('clave usa la etiqueta si no hay fachada_clave', (select clave from lectura.v_fachada_unidades where etiqueta = 'F1' and proyecto_id = (select f from t)), 'F1');
select pg_temp.eqt('clave usa fachada_clave cuando existe', (select clave from lectura.v_fachada_unidades where etiqueta = 'F5' and proyecto_id = (select f from t)), 'X-5');
select pg_temp.eqt('la etiqueta sigue siendo la etiqueta', (select etiqueta from lectura.v_fachada_unidades where unidad_venta_id = (select id from u where clave = 'F5')), 'F5');

-- m² de contrato desde los componentes
select pg_temp.eq('F1 m2_interior = 70 + 5', (select m2_interior from lectura.v_fachada_unidades where etiqueta = 'F1' and proyecto_id = (select f from t)), 75);
select pg_temp.eq('F1 m2_exterior = 12.5 + (nulo = 0)', (select m2_exterior from lectura.v_fachada_unidades where etiqueta = 'F1' and proyecto_id = (select f from t)), 12.5);
select pg_temp.eq('F6 fusionada: m2_interior = 40 + 40', (select m2_interior from lectura.v_fachada_unidades where etiqueta = 'F6' and proyecto_id = (select f from t)), 80);
select pg_temp.eq('F6 fusionada: m2_exterior = 8 + 8', (select m2_exterior from lectura.v_fachada_unidades where etiqueta = 'F6' and proyecto_id = (select f from t)), 16);
select pg_temp.eq('sin componentes: m2_interior nulo', (select coalesce(m2_interior, -1) from lectura.v_fachada_unidades where etiqueta = 'F2' and proyecto_id = (select f from t)), -1);
select pg_temp.eq('m2 de la vista + m2_total de v_unidades coinciden (F1)',
  (select m2_interior + m2_exterior from lectura.v_fachada_unidades where etiqueta = 'F1' and proyecto_id = (select f from t)),
  (select m2_total from lectura.v_unidades where etiqueta = 'F1' and proyecto_id = (select f from t)));

-- ---------------------------------------------------------------------------
-- fachada_clave: única por proyecto, limpia
-- ---------------------------------------------------------------------------
do $$
begin
  begin
    update canonico.unidades_venta set fachada_clave = 'X-5'
     where etiqueta = 'F6' and proyecto_id = (select f from t);
    raise exception 'FALLA: dos unidades del mismo proyecto con la misma fachada_clave deberían rechazarse';
  exception when unique_violation then
    raise notice 'ok: fachada_clave repetida en el mismo proyecto se rechaza';
  end;
  begin
    update canonico.unidades_venta set fachada_clave = ' F6 '
     where etiqueta = 'F6' and proyecto_id = (select f from t);
    raise exception 'FALLA: fachada_clave con espacios en los extremos debería rechazarse';
  exception when check_violation then
    raise notice 'ok: fachada_clave con espacios se rechaza';
  end;
  begin
    update canonico.unidades_venta set fachada_clave = ''
     where etiqueta = 'F6' and proyecto_id = (select f from t);
    raise exception 'FALLA: fachada_clave vacía debería rechazarse';
  exception when check_violation then
    raise notice 'ok: fachada_clave vacía se rechaza';
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Clave efectiva única por proyecto (trigger): fachada_clave vs. etiquetas
-- ---------------------------------------------------------------------------
do $$
begin
  -- El caso de la revisión: la fachada_clave de F6 es la ETIQUETA de F2.
  begin
    update canonico.unidades_venta set fachada_clave = 'F2'
     where etiqueta = 'F6' and proyecto_id = (select f from t);
    raise exception 'FALLA: fachada_clave igual a la etiqueta de otra unidad debería rechazarse';
  exception when unique_violation then
    raise notice 'ok: fachada_clave = etiqueta de otra unidad se rechaza';
  end;
  begin
    update canonico.unidades_venta set fachada_clave = 'f2'
     where etiqueta = 'F6' and proyecto_id = (select f from t);
    raise exception 'FALLA: la comparación debería ignorar mayúsculas';
  exception when unique_violation then
    raise notice 'ok: el choque ignora mayúsculas';
  end;
  -- Al revés: cambiar una etiqueta para que choque con una fachada_clave ajena.
  begin
    update canonico.unidades_venta set etiqueta = 'x-5'
     where etiqueta = 'F2' and proyecto_id = (select f from t);
    raise exception 'FALLA: etiqueta igual a la fachada_clave de otra unidad debería rechazarse';
  exception when unique_violation then
    raise notice 'ok: etiqueta = fachada_clave de otra unidad se rechaza';
  end;
  -- Altas que SOLO el trigger detecta (el unique de la 004 compara exacto).
  begin
    insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta)
    select org, f, 'f1' from t;
    raise exception 'FALLA: alta con etiqueta que solo difiere en mayúsculas debería rechazarse';
  exception when unique_violation then
    raise notice 'ok: alta "f1" (difiere de "F1" solo en mayúsculas) se rechaza';
  end;
  begin
    insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta)
    select org, f, ' F1 ' from t;
    raise exception 'FALLA: alta con espacios en los extremos debería rechazarse';
  exception when unique_violation then
    raise notice 'ok: alta " F1 " se rechaza';
  end;
  -- Espacios internos: 'A 2' / 'A  2' / 'a<tab>2' son la misma clave.
  insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta)
  select org, f, 'A 2' from t;
  begin
    insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta)
    select org, f, 'A  2' from t;
    raise exception 'FALLA: "A  2" debería chocar con "A 2"';
  exception when unique_violation then
    raise notice 'ok: "A  2" choca con "A 2" (espacios internos colapsados)';
  end;
  begin
    insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta)
    select org, f, E'a\t2' from t;
    raise exception 'FALLA: "a<tab>2" debería chocar con "A 2"';
  exception when unique_violation then
    raise notice 'ok: "a<tab>2" choca con "A 2"';
  end;
  begin
    insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, fachada_clave)
    select org, f, 'F9', 'F3' from t;
    raise exception 'FALLA: alta con fachada_clave igual a una etiqueta debería rechazarse';
  exception when unique_violation then
    raise notice 'ok: alta con fachada_clave = etiqueta ajena se rechaza';
  end;
  -- Etiqueta EXACTA ya existente: `on conflict do nothing` no lanza error y no duplica
  -- (el trigger la deja pasar y la resuelve el unique de la 004).
  insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta)
  select org, f, 'A 2' from t
  on conflict (proyecto_id, etiqueta) do nothing;
  if (select count(*) from canonico.unidades_venta where proyecto_id = (select f from t) and etiqueta = 'A 2') <> 1 then
    raise exception 'FALLA: el on conflict de una etiqueta existente duplicó la unidad';
  end if;
  raise notice 'ok: insert on conflict do nothing de una etiqueta existente no lanza ni duplica';
  -- Casos válidos: otra clave libre; la misma clave en OTRO proyecto (G1 ya usa X-5).
  update canonico.unidades_venta set fachada_clave = 'F6-plano'
   where etiqueta = 'F6' and proyecto_id = (select f from t);
  raise notice 'ok: una fachada_clave libre se acepta';
  update canonico.unidades_venta set fachada_clave = 'F6-plano'
   where etiqueta = 'G1' and proyecto_id = (select g from t);
  raise notice 'ok: la misma clave en otro proyecto se acepta';
  -- Reescribir la propia fila sin cambiar la clave no choca consigo misma.
  update canonico.unidades_venta set etiqueta = etiqueta
   where etiqueta = 'F5' and proyecto_id = (select f from t);
  raise notice 'ok: la fila no choca consigo misma';
end $$;

-- ---------------------------------------------------------------------------
-- canonico.fachadas: forma mínima y unicidad por proyecto
-- ---------------------------------------------------------------------------
insert into canonico.fachadas (organizacion_id, proyecto_id, geometria, version, fuente_ref)
select org, f,
  '{"version":1,"niveles":[{"nivel":1}],"cuerpos":[{"id":"X","nombre":"Cuerpo X"}],"unidades":{"F1":{"cuerpo":"X","nivel":1}}}'::jsonb,
  1, '{"archivo":"sintetico.json"}'::jsonb
from t;
select pg_temp.eq('la fachada válida se inserta', (select count(*) from canonico.fachadas where proyecto_id = (select f from t)), 1);

do $$
begin
  begin
    insert into canonico.fachadas (organizacion_id, proyecto_id, geometria)
    select org, g, '{"version":1,"niveles":[],"cuerpos":[]}'::jsonb from t;
    raise exception 'FALLA: una geometría sin unidades debería rechazarse';
  exception when check_violation then
    raise notice 'ok: JSON sin "unidades" se rechaza';
  end;
  begin
    insert into canonico.fachadas (organizacion_id, proyecto_id, geometria)
    select org, g, '[1,2,3]'::jsonb from t;
    raise exception 'FALLA: una geometría que no es objeto debería rechazarse';
  exception when check_violation then
    raise notice 'ok: JSON que no es objeto se rechaza';
  end;
  begin
    insert into canonico.fachadas (organizacion_id, proyecto_id, geometria)
    select org, g, '{"version":1,"niveles":{},"cuerpos":[],"unidades":{}}'::jsonb from t;
    raise exception 'FALLA: niveles que no es lista debería rechazarse';
  exception when check_violation then
    raise notice 'ok: "niveles" que no es lista se rechaza';
  end;
  begin
    insert into canonico.fachadas (organizacion_id, proyecto_id, geometria, version)
    select org, g, '{"version":2,"niveles":[],"cuerpos":[],"unidades":{}}'::jsonb, 1 from t;
    raise exception 'FALLA: version de la columna distinta de la del JSON debería rechazarse';
  exception when check_violation then
    raise notice 'ok: version de la columna distinta de la del JSON se rechaza';
  end;
  begin
    insert into canonico.fachadas (organizacion_id, proyecto_id, geometria)
    select org, f, '{"version":1,"niveles":[],"cuerpos":[],"unidades":{}}'::jsonb from t;
    raise exception 'FALLA: una segunda fachada del mismo proyecto debería rechazarse';
  exception when unique_violation then
    raise notice 'ok: una sola fachada por proyecto';
  end;
end $$;

-- (`actualizado_en` lo mueve el trigger con now(), que dentro de una transacción
-- no avanza: no se puede medir aquí sin salir de la transacción.)

-- borrar el proyecto borra su fachada (cascade)
-- (los componentes se quitan antes: `unidad_id` es on delete restrict)
delete from canonico.unidad_venta_componente where unidad_venta_id in (select id from u);
delete from canonico.proyectos where id = (select f from t);
select pg_temp.eq('borrar el proyecto borra su fachada', (select count(*) from canonico.fachadas where proyecto_id = (select f from t)), 0);

rollback;
