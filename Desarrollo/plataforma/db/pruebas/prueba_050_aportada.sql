-- Prueba semántica de la migración 050 — estatus `aportada` y pagos en especie.
-- Task 066, Fase 1.
--
-- 🛑 SOLO contra una base desechable con la serie 001-050 aplicada:
--
--   psql "postgres://postgres:desechable@localhost:55432/riberalta" \
--        -v ON_ERROR_STOP=1 -f db/pruebas/prueba_050_aportada.sql
--
-- No necesita el montaje de aislamiento: crea su propia organización y dos
-- proyectos sintéticos. Todo corre en UNA transacción que termina en ROLLBACK
-- (y cualquier `raise exception` la aborta): no deja nada.
--
-- Proyecto P (con permuta y especie):
--   U1 vendida     precio 1000  caja 400 (cuenta A) + especie 100 (cuenta A)  plan vencido 600
--   U2 aportada    precio 2000  sin pagos
--   U3 disponible  precio  500  sin pagos
--   U4 apartada    precio  300  caja 50 (cuenta A)
-- Proyecto C (control: sin aportadas ni especie; las cifras son las de siempre):
--   C1 vendida     precio 1000  caja 300
--   C2 disponible  precio  200  caja  50   (una disponible con abono)
--   C3 disponible  precio null  caja  10   (precio nulo)
-- Proyecto D (D5: aportada con plan):
--   D1 aportada    precio 5000  plan 100 (vigente) caja 30 + especie 20  -> por_cobrar 100 - 50 = 50
--   D2 aportada    precio 5000  sin plan                                  -> por_cobrar 0
--   D3 vendida     precio 1000  caja 300  (I1: el proyecto cobra 300, no 330; por_cobrar 750)
--   D1 tiene además un renglón de plan REEMPLAZADO (conocido_hasta no nulo) que no cuenta.

begin;

create function pg_temp.eq(p_desc text, p_obtenido numeric, p_esperado numeric) returns void language plpgsql as $$
begin
  if p_obtenido is distinct from p_esperado then
    raise exception 'FALLA: % — esperado %, obtenido %', p_desc, p_esperado, p_obtenido;
  end if;
  raise notice 'ok: %', p_desc;
end $$;

create temp table t as
select gen_random_uuid() as org, gen_random_uuid() as p, gen_random_uuid() as c, gen_random_uuid() as d, gen_random_uuid() as cuenta;

insert into canonico.organizaciones (id, nombre, slug) select org, 'Prueba 050', 'prueba-050' from t;
insert into canonico.proyectos (id, organizacion_id, nombre, slug)
  select p, org, 'P 050', 'p-050' from t union all select c, org, 'C 050', 'c-050' from t
  union all select d, org, 'D 050', 'd-050' from t;
insert into canonico.cuentas (id, organizacion_id, nombre) select cuenta, org, 'Cuenta A 050' from t;

create temp table u (clave text primary key, id uuid, proy uuid);
with n(clave, proy, etiqueta, precio, estatus) as (
  select 'U1', p, 'U1', 1000::numeric, 'vendida'    from t union all
  select 'U2', p, 'U2', 2000,          'aportada'   from t union all
  select 'U3', p, 'U3',  500,          'disponible' from t union all
  select 'U4', p, 'U4',  300,          'apartada'   from t union all
  select 'C1', c, 'C1', 1000,          'vendida'    from t union all
  select 'C2', c, 'C2',  200,          'disponible' from t union all
  select 'C3', c, 'C3', null,          'disponible' from t union all
  select 'D1', d, 'D1', 5000,          'aportada'   from t union all
  select 'D2', d, 'D2', 5000,          'aportada'   from t union all
  select 'D3', d, 'D3', 1000,          'vendida'    from t
), ins as (
  insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, precio_lista, estatus)
  select (select org from t), n.proy, n.etiqueta, n.precio, n.estatus::canonico.estatus_venta from n
  returning id, etiqueta
)
insert into u select n.clave, ins.id, n.proy from n join ins on ins.etiqueta = n.clave;

insert into canonico.pagos_recibidos
  (organizacion_id, proyecto_id, unidad_venta_id, monto, fecha_recibido, forma_pago, cuenta_id, business_key)
select (select org from t), u.proy, u.id, x.monto, date_trunc('month', current_date)::date, x.forma,
       case when x.cuenta then (select cuenta from t) end, 'p050-' || x.clave || '-' || x.forma
from (values
  ('U1', 400, 'transferencia', true),
  ('U1', 100, 'especie',       true),   -- especie CON cuenta_id: no debe entrar a la caja de la cuenta
  ('U4',  50, 'transferencia', true),
  ('C1', 300, 'transferencia', false),
  ('C2',  50, 'efectivo',      false),
  ('C3',  10, 'efectivo',      false),
  ('D1',  30, 'transferencia', false),
  ('D1',  20, 'especie',       false),
  ('D3', 300, 'transferencia', false)
) as x(clave, monto, forma, cuenta)
join u on u.clave = x.clave;

insert into canonico.plan_pagos (organizacion_id, proyecto_id, unidad_venta_id, monto, fecha_programada, business_key)
select (select org from t), u.proy, u.id, 600, current_date - 1, 'p050-plan-U1' from u where clave = 'U1';

-- D1: aportada CON plan (D5).
insert into canonico.plan_pagos (organizacion_id, proyecto_id, unidad_venta_id, monto, fecha_programada, business_key)
select (select org from t), u.proy, u.id, 100, current_date - 1, 'p050-plan-D1' from u where clave = 'D1';

-- Un plan REEMPLAZADO de D1 (conocido_hasta no nulo): no cuenta para lo pactado.
insert into canonico.plan_pagos (organizacion_id, proyecto_id, unidad_venta_id, monto, fecha_programada, business_key, conocido_hasta)
select (select org from t), u.proy, u.id, 999, current_date - 1, 'p050-plan-D1-viejo', now() from u where clave = 'D1';

-- Saldo inicial de U1 (lo ya pagado al corte): cuenta en el contrato, no en lo mensual.
insert into canonico.plan_pagos (organizacion_id, proyecto_id, unidad_venta_id, concepto, numero_pago, monto, fecha_programada, business_key)
select (select org from t), u.proy, u.id, 'saldo_inicial', 0, 300, current_date - 90, 'p050-plan-U1-saldo' from u where clave = 'U1';

-- ---------------------------------------------------------------------------
-- v_unidades
-- ---------------------------------------------------------------------------
select pg_temp.eq('v_unidades U1 cobrado = solo caja', (select cobrado from lectura.v_unidades where etiqueta = 'U1' and proyecto_id = (select p from t)), 400);
select pg_temp.eq('v_unidades U1 por_cobrar = precio − caja − especie', (select por_cobrar from lectura.v_unidades where etiqueta = 'U1' and proyecto_id = (select p from t)), 500);
select pg_temp.eq('v_unidades U2 aportada con precio: por_cobrar 0', (select por_cobrar from lectura.v_unidades where etiqueta = 'U2' and proyecto_id = (select p from t)), 0);
select pg_temp.eq('v_unidades U2 aportada: cobrado 0', (select cobrado from lectura.v_unidades where etiqueta = 'U2' and proyecto_id = (select p from t)), 0);
select pg_temp.eq('v_unidades U3 disponible: por_cobrar = precio', (select por_cobrar from lectura.v_unidades where etiqueta = 'U3' and proyecto_id = (select p from t)), 500);
select pg_temp.eq('v_unidades U4 apartada: por_cobrar', (select por_cobrar from lectura.v_unidades where etiqueta = 'U4' and proyecto_id = (select p from t)), 250);

-- D5: aportada con plan = pactado_total − (cobrado + especie); sin plan = 0.
select pg_temp.eq('v_unidades D1 aportada con plan: por_cobrar = 100 − (30 + 20)', (select por_cobrar from lectura.v_unidades where etiqueta = 'D1' and proyecto_id = (select d from t)), 50);
select pg_temp.eq('v_unidades D1 aportada con plan: cobrado es solo caja', (select cobrado from lectura.v_unidades where etiqueta = 'D1' and proyecto_id = (select d from t)), 30);
select pg_temp.eq('v_unidades D2 aportada sin plan: por_cobrar 0', (select por_cobrar from lectura.v_unidades where etiqueta = 'D2' and proyecto_id = (select d from t)), 0);

-- I1: v_valor_proyecto del proyecto D (aportadas con y sin plan + una vendida)
select pg_temp.eq('v_valor_proyecto D cobrado excluye el cobrado de las aportadas (300, no 330)', (select cobrado from lectura.v_valor_proyecto where proyecto_id = (select d from t)), 300);
select pg_temp.eq('v_valor_proyecto D vendido = 1000', (select vendido from lectura.v_valor_proyecto where proyecto_id = (select d from t)), 1000);
select pg_temp.eq('v_valor_proyecto D por_cobrar = 1000 − 300 + 50 de la aportada con plan', (select por_cobrar from lectura.v_valor_proyecto where proyecto_id = (select d from t)), 750);
select pg_temp.eq('v_valor_proyecto D valor_total sigue incluyendo las aportadas', (select valor_total from lectura.v_valor_proyecto where proyecto_id = (select d from t)), 11000);
select pg_temp.eq('v_resumen_proyecto D pct_cobrado = 300 / 1000', (select pct_cobrado from lectura.v_resumen_proyecto where proyecto_id = (select d from t)), 30.00);

-- I1 borde: proyecto SOLO con aportadas y disponibles (sin ventas): `vendido` es nulo
-- pero la aportada con plan debe 100; por_cobrar no puede quedar nulo.
create temp table te as select gen_random_uuid() as e;
insert into canonico.proyectos (id, organizacion_id, nombre, slug)
  select e, (select org from t), 'E 050', 'e-050' from te;
insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, precio_lista, estatus)
  select (select org from t), e, x.et, 5000, x.es::canonico.estatus_venta from te
  cross join (values ('E1', 'aportada'), ('E2', 'disponible')) as x(et, es);
insert into canonico.plan_pagos (organizacion_id, proyecto_id, unidad_venta_id, monto, fecha_programada, business_key)
  select (select org from t), e, (select id from canonico.unidades_venta where proyecto_id = e and etiqueta = 'E1'), 100, current_date - 1, 'p050-plan-E1' from te;
select pg_temp.eq('v_valor_proyecto E (solo aportadas y disponibles): vendido es nulo', (select count(*) from lectura.v_valor_proyecto where proyecto_id = (select e from te) and vendido is null), 1);
select pg_temp.eq('v_valor_proyecto E: por_cobrar = 100 de la aportada con plan, no nulo', (select por_cobrar from lectura.v_valor_proyecto where proyecto_id = (select e from te)), 100);

-- ---------------------------------------------------------------------------
-- v_inventario
-- ---------------------------------------------------------------------------
select pg_temp.eq('v_inventario aportadas', (select aportadas from lectura.v_inventario where proyecto_id = (select p from t)), 1);
select pg_temp.eq('v_inventario unidades_venta cuenta todas', (select unidades_venta from lectura.v_inventario where proyecto_id = (select p from t)), 4);
select pg_temp.eq('v_inventario disponibles no suma la aportada', (select disponibles from lectura.v_inventario where proyecto_id = (select p from t)), 1);
select pg_temp.eq('v_inventario apartadas', (select apartadas from lectura.v_inventario where proyecto_id = (select p from t)), 1);
select pg_temp.eq('v_inventario vendidas no suma la aportada', (select vendidas from lectura.v_inventario where proyecto_id = (select p from t)), 1);
select pg_temp.eq('v_inventario pct_vendido: 1 de 3 a la venta', (select pct_vendido from lectura.v_inventario where proyecto_id = (select p from t)), 33.33);

-- ---------------------------------------------------------------------------
-- v_valor_proyecto
-- ---------------------------------------------------------------------------
select pg_temp.eq('v_valor_proyecto valor_total incluye la aportada', (select valor_total from lectura.v_valor_proyecto where proyecto_id = (select p from t)), 3800);
select pg_temp.eq('v_valor_proyecto vendido excluye disponible y aportada', (select vendido from lectura.v_valor_proyecto where proyecto_id = (select p from t)), 1300);
select pg_temp.eq('v_valor_proyecto por_vender', (select por_vender from lectura.v_valor_proyecto where proyecto_id = (select p from t)), 500);
select pg_temp.eq('v_valor_proyecto cobrado = solo caja', (select cobrado from lectura.v_valor_proyecto where proyecto_id = (select p from t)), 450);
select pg_temp.eq('v_valor_proyecto por_cobrar = vendido − caja − especie', (select por_cobrar from lectura.v_valor_proyecto where proyecto_id = (select p from t)), 750);

-- ---------------------------------------------------------------------------
-- Cobranza, flujo y caja: la especie NO es caja
-- ---------------------------------------------------------------------------
select pg_temp.eq('v_cobranza recibido sin especie', (select sum(recibido) from lectura.v_cobranza where proyecto_id = (select p from t)), 450);
select pg_temp.eq('v_cobranza_mensual recibido sin especie', (select sum(recibido) from lectura.v_cobranza_mensual where proyecto_id = (select p from t)), 450);
select pg_temp.eq('v_cobranza_mensual pagos sin especie', (select sum(pagos) from lectura.v_cobranza_mensual where proyecto_id = (select p from t)), 2);
select pg_temp.eq('v_flujo_mensual cobranza sin especie', (select sum(monto) from lectura.v_flujo_mensual where proyecto_id = (select p from t) and concepto = 'cobranza'), 450);
select pg_temp.eq('v_caja_por_cuenta ingresos sin la especie con cuenta_id', (select ingresos from lectura.v_caja_por_cuenta where proyecto_id = (select p from t) and cuenta_id = (select cuenta from t)), 450);
select pg_temp.eq('v_caja_por_cuenta saldo', (select saldo from lectura.v_caja_por_cuenta where proyecto_id = (select p from t) and cuenta_id = (select cuenta from t)), 450);

-- ---------------------------------------------------------------------------
-- v_cobranza_unidad: misma base (caja + especie) que por_cobrar
-- ---------------------------------------------------------------------------
select pg_temp.eq('v_cobranza_unidad U1 avance_pct con especie', (select avance_pct from lectura.v_cobranza_unidad where etiqueta = 'U1' and proyecto_id = (select p from t)), 50.00);
select pg_temp.eq('v_cobranza_unidad U1 cobrado_especie', (select cobrado_especie from lectura.v_cobranza_unidad where etiqueta = 'U1' and proyecto_id = (select p from t)), 100);
select pg_temp.eq('v_cobranza_unidad U1 cobrado sigue siendo caja', (select cobrado from lectura.v_cobranza_unidad where etiqueta = 'U1' and proyecto_id = (select p from t)), 400);
select pg_temp.eq('v_cobranza_unidad U1 pactado_total incluye el saldo inicial (600 + 300)', (select pactado_total from lectura.v_cobranza_unidad where etiqueta = 'U1' and proyecto_id = (select p from t)), 900);
select pg_temp.eq('v_cobranza_unidad U1 debia_a_hoy incluye el saldo inicial', (select debia_a_hoy from lectura.v_cobranza_unidad where etiqueta = 'U1' and proyecto_id = (select p from t)), 900);
select pg_temp.eq('v_cobranza_unidad U1 diferencia = (caja + especie) − debía', (select diferencia from lectura.v_cobranza_unidad where etiqueta = 'U1' and proyecto_id = (select p from t)), -400);
select pg_temp.eq('v_cobranza_unidad U1 cobrado + especie + por_cobrar = precio',
  (select cobrado + cobrado_especie + por_cobrar from lectura.v_cobranza_unidad where etiqueta = 'U1' and proyecto_id = (select p from t)), 1000);
select pg_temp.eq('v_cobranza_unidad U2 aportada avance 0', (select avance_pct from lectura.v_cobranza_unidad where etiqueta = 'U2' and proyecto_id = (select p from t)), 0);

-- ---------------------------------------------------------------------------
-- saldo_inicial: fuera de lo mensual, dentro del contrato y del estado de cuenta
-- ---------------------------------------------------------------------------
select pg_temp.eq('v_cobranza_mensual programado excluye el saldo inicial', (select sum(programado) from lectura.v_cobranza_mensual where proyecto_id = (select p from t)), 600);
select pg_temp.eq('v_cobranza programado excluye el saldo inicial', (select sum(programado) from lectura.v_cobranza where proyecto_id = (select p from t)), 600);
select pg_temp.eq('v_estado_cuenta_unidad U1 trae los dos renglones del plan', (select count(*) from lectura.v_estado_cuenta_unidad where unidad_venta_id = (select id from u where clave = 'U1')), 2);
select pg_temp.eq('v_estado_cuenta_unidad U1 incluye el saldo inicial en lo pactado', (select sum(monto) from lectura.v_estado_cuenta_unidad where unidad_venta_id = (select id from u where clave = 'U1')), 900);
select pg_temp.eq('v_estado_cuenta_unidad: el saldo inicial (el más antiguo) es el primero que cubre lo cobrado', (select cubierto from lectura.v_estado_cuenta_unidad where unidad_venta_id = (select id from u where clave = 'U1') and concepto::text = 'saldo_inicial'), 300);

-- ---------------------------------------------------------------------------
-- Control: proyecto sin aportadas ni especie — las cifras de siempre
-- ---------------------------------------------------------------------------
select pg_temp.eq('control v_unidades C1 por_cobrar', (select por_cobrar from lectura.v_unidades where etiqueta = 'C1' and proyecto_id = (select c from t)), 700);
select pg_temp.eq('control v_unidades C2 (disponible con abono) por_cobrar', (select por_cobrar from lectura.v_unidades where etiqueta = 'C2' and proyecto_id = (select c from t)), 150);
select pg_temp.eq('control v_unidades C3 (precio nulo) por_cobrar sigue nulo', (select coalesce(por_cobrar, -1) from lectura.v_unidades where etiqueta = 'C3' and proyecto_id = (select c from t)), -1);
select pg_temp.eq('control v_inventario aportadas = 0', (select aportadas from lectura.v_inventario where proyecto_id = (select c from t)), 0);
select pg_temp.eq('control v_inventario disponibles', (select disponibles from lectura.v_inventario where proyecto_id = (select c from t)), 2);
select pg_temp.eq('control v_inventario pct_vendido = 1 de 3', (select pct_vendido from lectura.v_inventario where proyecto_id = (select c from t)), 33.33);
select pg_temp.eq('control v_valor_proyecto valor_total', (select valor_total from lectura.v_valor_proyecto where proyecto_id = (select c from t)), 1200);
select pg_temp.eq('control v_valor_proyecto vendido', (select vendido from lectura.v_valor_proyecto where proyecto_id = (select c from t)), 1000);
select pg_temp.eq('control v_valor_proyecto por_vender', (select por_vender from lectura.v_valor_proyecto where proyecto_id = (select c from t)), 200);
select pg_temp.eq('control v_valor_proyecto cobrado', (select cobrado from lectura.v_valor_proyecto where proyecto_id = (select c from t)), 360);
-- La fórmula de siempre: vendido − Σ cobrado de TODAS las unidades (incluida la disponible con abono).
select pg_temp.eq('control v_valor_proyecto por_cobrar = 1000 − 360', (select por_cobrar from lectura.v_valor_proyecto where proyecto_id = (select c from t)), 640);
select pg_temp.eq('control v_cobranza_unidad C1 avance_pct', (select avance_pct from lectura.v_cobranza_unidad where etiqueta = 'C1' and proyecto_id = (select c from t)), 30.00);
select pg_temp.eq('control v_cobranza_unidad C3 avance_pct nulo sin precio', (select coalesce(avance_pct, -1) from lectura.v_cobranza_unidad where etiqueta = 'C3' and proyecto_id = (select c from t)), -1);
select pg_temp.eq('control v_cobranza_mensual recibido', (select sum(recibido) from lectura.v_cobranza_mensual where proyecto_id = (select c from t)), 360);

-- ---------------------------------------------------------------------------
-- El check de forma_pago acepta especie y permuta, y sigue rechazando lo demás
-- ---------------------------------------------------------------------------
do $$
begin
  begin
    insert into canonico.pagos_recibidos (organizacion_id, proyecto_id, monto, fecha_recibido, forma_pago, business_key)
    select org, p, 1, current_date, 'permuta', 'p050-permuta' from t;
  exception when check_violation then
    raise exception 'FALLA: forma_pago permuta debería aceptarse';
  end;
  begin
    insert into canonico.pagos_recibidos (organizacion_id, proyecto_id, monto, fecha_recibido, forma_pago, business_key)
    select org, p, 1, current_date, 'bitcoin', 'p050-bitcoin' from t;
    raise exception 'FALLA: forma_pago bitcoin debería rechazarse';
  exception when check_violation then
    raise notice 'ok: forma_pago fuera de lista se rechaza';
  end;
end $$;

\echo 'prueba_050_aportada: todo coincide (se deshace con ROLLBACK)'
rollback;
