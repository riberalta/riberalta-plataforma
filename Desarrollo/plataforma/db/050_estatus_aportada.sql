-- =============================================================================
-- 050 · Estatus de venta `aportada` y pagos en especie / permuta
-- =============================================================================
-- Task 066, Fase 1 (3-dic-2026). Rubén Darío 71 trae dos cosas que la
-- plataforma no sabe decir:
--
--   · Unidades DADAS EN PERMUTA (`aportada` en la fuente): el dueño del
--     terreno recibe la unidad a cambio del terreno. No hay comprador que pague,
--     no hay caja y no hay nada por cobrar.
--   · Pagos EN ESPECIE (forma de pago "En especie" / `tipo` especie y
--     `aportacion` en la cobranza): valor recibido que no entró a ninguna cuenta.
--
-- Hoy `canonico.estatus_venta` es `disponible · apartada · vendida · escriturada
-- · finiquitada · cancelada`. Cargar una permuta como `vendida` infla "vendido",
-- "por cobrar" y "% cobrado" con dinero que nunca va a existir; como
-- `disponible` la ofrece a la venta. Y un pago en especie sumado a `cobrado`
-- hace que la cobranza y la tesorería digan que entró caja que no entró.
--
-- DECISIONES (regla 2: todo número vive en la vista)
--
-- 1. `aportada` es un valor NUEVO del enum, con su PROPIA CUBETA. No es
--    disponible, no es apartada, no es vendida:
--      · `lectura.v_inventario` gana la columna `aportadas` (al final) y
--        `disponibles` / `apartadas` / `vendidas` no la cuentan (sus listas ya
--        eran explícitas). `unidades_venta` sigue contando TODAS las filas.
--      · `pct_vendido` ya no la lleva en el denominador: una unidad que no está
--        a la venta no puede bajar el porcentaje vendido.
--      · `lectura.v_valor_proyecto`: `vendido` la excluye (antes era "todo lo
--        que no es disponible"). `valor_total` NO cambia: sigue siendo el valor
--        de todo el inventario, aportadas incluidas (decisión de Alberto, 4-dic-2026).
--      · `lectura.v_unidades.por_cobrar` = 0 para una `aportada` sin plan de pagos;
--        con plan (permuta con pago complementario, D5 de Alberto, 4-dic-2026) =
--        pactado_total − (cobrado + especie). `v_valor_proyecto` (I1): `cobrado` y
--        la especie excluyen las aportadas (como `vendido`) y `por_cobrar` suma
--        el `por_cobrar` de las aportadas con plan.
--
-- 2. Un pago es EN ESPECIE o PERMUTA cuando `pagos_recibidos.forma_pago` vale
--    'especie' o 'permuta'. Es el cambio mínimo: `forma_pago` ya existe, ya es
--    un `check` de lista cerrada y ya viaja por toda la ingesta (026/032/047),
--    así que no hace falta columna nueva, ni tabla, ni tocar `aplicar_corrida`.
--    Solo se amplía el `check`. `canonico.gastos.forma_pago` no se toca.
--
-- 3. Un pago así NO es caja. Se excluye de todo lo que mide efectivo:
--      v_unidades.cobrado, v_cobranza.recibido, v_cobranza_mensual.recibido,
--      v_flujo_mensual (concepto 'cobranza'), v_caja_por_cuenta.ingresos.
--    Pero SÍ liquida deuda: `v_unidades.por_cobrar` = precio − cobrado(caja) −
--    cobrado(especie y permuta). Así `precio = cobrado + especie + por_cobrar`
--    y el valor recibido en especie no desaparece de la unidad. No se agrega
--    columna `cobrado_especie` a `v_unidades`: tiene dependientes y un
--    `create or replace` no puede quitar columnas al revertir.
--
--    `v_cobranza_unidad` (columna nueva `cobrado_especie`, al final) usa la
--    MISMA base: `avance_pct` y `diferencia` miden caja + especie (cobertura
--    del contrato), igual que `v_estado_cuenta_unidad`, que aplica FIFO sobre
--    todo lo recibido. Así no hay atraso falso frente al estado de cuenta, y
--    `cobrado` + `cobrado_especie` + `por_cobrar` = precio. `cobrado` sigue
--    siendo solo caja.
--    `v_trazabilidad_cobranza` lista todos los pagos (es trazabilidad, no suma);
--    agregarle `forma_pago` queda para la Fase 3.
--
-- QUÉ CAMBIA Y QUÉ NO PARA PROYECTOS EXISTENTES (sin aportadas ni especie)
--    Ninguna cifra cambia. Cada fórmula nueva es la anterior más un término que
--    vale cero o un filtro que no excluye nada cuando no hay `aportada` ni
--    `forma_pago` especie/permuta: `vendido` (not in disponible, aportada ≡
--    <> disponible); `por_cobrar` de v_unidades y v_valor_proyecto (precio −
--    caja − 0, con sus mismos nulos y la misma suma sobre unidades disponibles
--    con abono: v_valor_proyecto.por_cobrar sigue siendo `vendido − Σ cobrado`
--    de TODAS las unidades); `pct_vendido` (denominador sin aportadas ≡ count(*));
--    `avance_pct` y `diferencia` (cobrado + 0). Lo que sí cambia, solo cuando
--    hay datos nuevos: aportadas fuera de vendido/disponible/pct, y la especie
--    fuera de la caja. `prueba_050_aportada.sql` fija ambos lados.
--
-- 4. `saldo_inicial` (decisión de Alberto, 4-dic-2026): valor nuevo de
--    `canonico.concepto_cobro`. Es lo ya pagado a la fecha del corte, que el
--    tablero de RD71 trae como un renglón "Pagado acumulado (estado de cuenta)"
--    dentro del plan de contrato. NO es una cuota programada de un mes:
--      · `v_cobranza.programado` y `v_cobranza_mensual.programado` lo EXCLUYEN
--        (inflaría el mes de su fecha con dinero que ya entró antes del corte).
--      · `v_cobranza_unidad` (pactado_total, debia_a_hoy, diferencia, avance) y
--        `v_estado_cuenta_unidad` (FIFO) lo INCLUYEN: el contrato pactó ese
--        monto y lo cobrado lo cubre. No cambian: ya leen todo el plan vigente.
--      · `v_flujo_mensual` no lee plan_pagos: no hay nada que ajustar.
--    Sin renglones `saldo_inicial` (todo proyecto existente) las dos vistas
--    mensuales son idénticas a las de antes: el filtro nuevo no excluye nada.
--
-- Ninguna de las vistas toca el valor `aportada` ni `saldo_inicial` como literal de enum: se
-- compara `estatus::text`. Postgres no deja USAR un valor de enum recién
-- agregado en la misma transacción en que se agregó (`unsafe use of new value`),
-- y esta migración lo agrega y reescribe vistas dentro de un solo `begin`.
--
-- Cada vista conserva su cuerpo EXACTO (la última definición vigente: 009 para
-- v_valor_proyecto / v_cobranza / v_flujo_mensual, 013 v_inventario, 015
-- v_unidades, 020 v_cobranza_mensual, 044 v_caja_por_cuenta, 045
-- v_cobranza_unidad) y cambia solo lo
-- marcado con `050:`. `create or replace` conserva los privilegios.
--
-- ROLLBACK (rollback/050_estatus_aportada_down.sql): restaura las siete vistas y
-- el `check`; FALLA con mensaje claro si existen filas `aportada`, pagos
-- 'especie'/'permuta' o renglones de plan `saldo_inicial` (no pierde datos).
-- ⚠️ Postgres no puede QUITAR un valor de un enum: las etiquetas `aportada` y
-- `saldo_inicial` quedan en sus tipos, sin filas ni referencias.
-- Volver a aplicar es idempotente (`add value if not exists`).
--
-- VERIFICACIÓN
-- Verificada en desechable el 4-dic-2026: serie 001–050 desde cero,
-- `prueba_050_aportada.sql` en verde, aplicar → revertir → aplicar, guarda del
-- down con fila aportada, cifras de proyectos existentes idénticas con y sin
-- la 050 (md5 de vistas), `pruebas:alcance` en verde, `validar_carga.py`
-- idéntico antes/después (San Jerónimo sintético). Pendiente: aplicar en
-- producción con aprobación y respaldo, luego `db:pull`. El PR de la Fase 1 NO
-- se fusiona antes de eso.
--
-- Esbozo de la prueba semántica (la ejecutable es `db/pruebas/prueba_050_aportada.sql`):
--
--   begin;
--   with p as (select id, organizacion_id from canonico.proyectos limit 1),
--   u as (
--     insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, precio_lista, estatus)
--     select organizacion_id, id, 'T-APORTADA', 1000, 'aportada' from p
--     union all select organizacion_id, id, 'T-VENDIDA', 1000, 'vendida' from p
--     returning id, proyecto_id, organizacion_id, etiqueta)
--   insert into canonico.pagos_recibidos
--     (organizacion_id, proyecto_id, unidad_venta_id, monto, fecha_recibido, forma_pago, business_key)
--   select organizacion_id, proyecto_id, id, 400, current_date, 'transferencia', 't-caja'  from u where etiqueta = 'T-VENDIDA'
--   union all
--   select organizacion_id, proyecto_id, id, 100, current_date, 'especie',       't-especie' from u where etiqueta = 'T-VENDIDA';
--   -- Esperado en T-VENDIDA: cobrado 400 (la especie NO es caja), por_cobrar 500.
--   -- Esperado en T-APORTADA: por_cobrar 0.
--   select etiqueta, estatus, cobrado, por_cobrar from lectura.v_unidades where etiqueta like 'T-%' order by 1;
--   -- Esperado: aportadas = 1 y no suma a disponibles, apartadas ni vendidas.
--   select aportadas, disponibles, apartadas, vendidas from lectura.v_inventario
--     where proyecto_id = (select proyecto_id from lectura.v_unidades where etiqueta = 'T-APORTADA');
--   -- Esperado: la especie no aparece en caja.
--   select sum(recibido) from lectura.v_cobranza_mensual
--     where proyecto_id = (select proyecto_id from lectura.v_unidades where etiqueta = 'T-APORTADA');
--   rollback;
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Enum: el valor nuevo
-- -----------------------------------------------------------------------------
alter type canonico.estatus_venta add value if not exists 'aportada';
-- 050 (saldo inicial): las vistas lo comparan con `concepto::text`, por la misma
-- razón que `aportada` (no se puede usar un valor de enum recién agregado dentro
-- de la transacción que lo agrega).
alter type canonico.concepto_cobro add value if not exists 'saldo_inicial';

-- -----------------------------------------------------------------------------
-- 2. pagos_recibidos.forma_pago admite 'especie' y 'permuta'
-- -----------------------------------------------------------------------------
-- El check de columna de la 006 se llama `pagos_recibidos_forma_pago_check`
-- salvo que alguien lo haya renombrado; se busca por contenido para no depender
-- del nombre.
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'canonico.pagos_recibidos'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%forma_pago%'
  loop
    execute format('alter table canonico.pagos_recibidos drop constraint %I', r.conname);
  end loop;
end
$$;

alter table canonico.pagos_recibidos
  add constraint pagos_recibidos_forma_pago_check
  check (forma_pago in ('efectivo','transferencia','cheque','tarjeta','otro','especie','permuta'));

comment on column canonico.pagos_recibidos.forma_pago is
  'especie y permuta (050): valor recibido que no es caja. No entra a cobrado, recibido, flujo ni saldo de cuenta; sí reduce por_cobrar de la unidad.';

-- -----------------------------------------------------------------------------
-- 3. v_unidades (cuerpo de la 015)
-- -----------------------------------------------------------------------------
create or replace view lectura.v_unidades
with (security_invoker = true) as
select
  uv.id                as unidad_venta_id,
  uv.proyecto_id,
  uv.etiqueta,
  uv.estatus,
  uv.canal,
  uv.fecha_venta,
  t.nombre             as cliente,
  uv.precio_lista,
  m.m2_total,
  case when coalesce(m.m2_total, 0) > 0
       then round(uv.precio_lista / m.m2_total, 2)
  end                  as precio_m2,
  m.unidades_fisicas,
  coalesce(c.cobrado, 0)                        as cobrado,
  -- 050: lo recibido en especie o permuta liquida deuda sin ser caja. Una
  -- aportada SIN plan de pagos no tiene nada por cobrar (0); una aportada CON
  -- plan (permuta con pago complementario, D5 de Alberto, 4-dic-2026) debe lo
  -- pactado menos lo recibido: pactado_total − (cobrado + especie).
  case when uv.estatus::text = 'aportada' then
         case when pl.pactado_total is not null
              then pl.pactado_total - coalesce(c.cobrado, 0) - coalesce(c.cobrado_especie, 0)
              else 0
         end
       else uv.precio_lista - coalesce(c.cobrado, 0) - coalesce(c.cobrado_especie, 0)
  end                                           as por_cobrar,
  -- Agregada por la 015. Va al final porque `create or replace` no admite otra
  -- posición, no porque importe menos que `fecha_venta`: son dos fechas
  -- independientes y las dos se muestran y se capturan.
  uv.fecha_escritura
from canonico.unidades_venta uv
left join canonico.terceros t on t.id = uv.cliente_id
left join lateral (
  select sum(coalesce(u.m2_interior, 0) + coalesce(u.m2_exterior, 0)) as m2_total,
         count(*)                                                     as unidades_fisicas
  from canonico.unidad_venta_componente uvc
  join canonico.unidades u on u.id = uvc.unidad_id
  where uvc.unidad_venta_id = uv.id
) m on true
left join lateral (
  -- 050: `cobrado` es solo caja; `cobrado_especie` solo alimenta por_cobrar.
  select sum(pr.monto) filter (where coalesce(pr.forma_pago, '') not in ('especie', 'permuta')) as cobrado,
         sum(pr.monto) filter (where pr.forma_pago in ('especie', 'permuta'))                  as cobrado_especie
  from canonico.pagos_recibidos pr
  where pr.unidad_venta_id = uv.id and not pr.cancelado
) c on true
left join lateral (
  -- 050 (D5): lo pactado del plan vigente (incluye `saldo_inicial`), como
  -- `v_cobranza_unidad.pactado_total`. Null si la unidad no tiene plan. Solo
  -- lo lee la rama `aportada`.
  select sum(pp.monto) as pactado_total
  from canonico.plan_pagos pp
  where pp.unidad_venta_id = uv.id
    and pp.conocido_hasta is null and pp.vigente_hasta is null
  having count(*) > 0
) pl on true;

comment on view lectura.v_unidades is
  'unidades_fisicas > 1 marca las unidades fusionadas (PB-03 y PB-04, PH-03 y PH-04). Las dos fechas son capturables desde el detalle de unidad: hoy están en null en las 30. Desde la 050: cobrado es solo caja (sin forma_pago especie/permuta); por_cobrar = precio − cobrado − especie; para una aportada (permuta) es 0 sin plan de pagos y pactado_total − (cobrado + especie) con plan (D5).';

-- -----------------------------------------------------------------------------
-- 4. v_inventario (cuerpo de la 013) + aportadas
-- -----------------------------------------------------------------------------
create or replace view lectura.v_inventario
with (security_invoker = true) as
select
  proyecto_id,
  count(*)                                                       as unidades_venta,
  sum(unidades_fisicas)                                          as unidades_fisicas,
  count(*) filter (where estatus = 'disponible')                 as disponibles,
  count(*) filter (where estatus = 'apartada')                   as apartadas,
  count(*) filter (where estatus in ('vendida','escriturada','finiquitada')) as vendidas,
  -- 050: las aportadas no están a la venta, no entran al denominador.
  round(
    100.0 * count(*) filter (where estatus in ('vendida','escriturada','finiquitada'))
    / nullif(count(*) filter (where estatus::text <> 'aportada'), 0), 2
  )                                                              as pct_vendido,
  sum(m2_total)                                                  as m2_totales,
  -- `nullif` en el divisor: sin m² capturados el resultado es null —"no
  -- disponible"— y no un cero que se leería como "el metro cuadrado vale cero".
  round(sum(precio_lista) / nullif(sum(m2_total), 0), 2)         as precio_m2_ponderado,
  -- 050: cubeta propia. Unidades dadas en permuta.
  count(*) filter (where estatus::text = 'aportada')             as aportadas
from lectura.v_unidades
group by proyecto_id;

comment on view lectura.v_inventario is
  'unidades_venta cuenta todas las filas. disponibles, apartadas, vendidas y aportadas (050, permuta) son cubetas disjuntas. pct_vendido excluye las aportadas del denominador.';

-- -----------------------------------------------------------------------------
-- 5. v_valor_proyecto (cuerpo de la 009)
-- -----------------------------------------------------------------------------
create or replace view lectura.v_valor_proyecto
with (security_invoker = true) as
select
  u.proyecto_id,
  sum(precio_lista)                                                        as valor_total,
  -- 050: vendido ya no es "todo lo que no es disponible": una aportada no es venta.
  sum(precio_lista) filter (where estatus::text not in ('disponible', 'aportada')) as vendido,
  sum(precio_lista) filter (where estatus =  'disponible')                 as por_vender,
  -- 050 (I1): el cobrado del proyecto excluye el de las aportadas, igual que
  -- `vendido` excluye su precio: lo que paga una aportada con plan (permuta con
  -- pago complementario) no reduce el por cobrar de las ventas ni infla el
  -- porcentaje cobrado. Sin aportadas el filtro no excluye nada.
  sum(cobrado) filter (where estatus::text <> 'aportada')                  as cobrado,
  -- 050: la fórmula de siempre (vendido − Σ cobrado de todas las unidades no
  -- aportadas) menos lo recibido en especie/permuta de esas unidades, MÁS lo que
  -- deben las aportadas con plan (v_unidades.por_cobrar de una aportada: 0 sin
  -- plan, pactado − recibido con plan; D5). Sin aportadas ni especie los dos
  -- términos nuevos valen 0 y el resultado es idéntico al anterior, nulos incluidos.
  -- Borde: un proyecto con aportadas y SIN ventas (solo aportadas y disponibles)
  -- tendría `vendido` nulo y, por la aritmética de nulos, `por_cobrar` nulo aunque
  -- una aportada con plan deba dinero. Con aportadas cada término se vuelve 0 si
  -- falta; sin aportadas (todo proyecto anterior a la 050) queda la fórmula de
  -- siempre, nulos incluidos.
  case when count(*) filter (where estatus::text = 'aportada') > 0 then
    coalesce(sum(precio_lista) filter (where estatus::text not in ('disponible', 'aportada')), 0)
      - coalesce(sum(cobrado) filter (where estatus::text <> 'aportada'), 0)
      - coalesce(e.cobrado_especie, 0)
      + coalesce(sum(u.por_cobrar) filter (where estatus::text = 'aportada'), 0)
  else
    sum(precio_lista) filter (where estatus::text not in ('disponible', 'aportada'))
      - sum(cobrado) filter (where estatus::text <> 'aportada')
      - coalesce(e.cobrado_especie, 0)
  end                                                                      as por_cobrar
from lectura.v_unidades u
left join (
  select pr.proyecto_id, sum(pr.monto) as cobrado_especie
  from canonico.pagos_recibidos pr
  join canonico.unidades_venta uv on uv.id = pr.unidad_venta_id
  where not pr.cancelado and pr.unidad_venta_id is not null
    and pr.forma_pago in ('especie', 'permuta')
    and uv.estatus::text <> 'aportada'
  group by pr.proyecto_id
) e on e.proyecto_id = u.proyecto_id
group by u.proyecto_id, e.cobrado_especie;

comment on view lectura.v_valor_proyecto is
  'Reproduce el bloque INGRESOS del P&L del cliente. El cobrado sale de pagos_recibidos aplicados (solo caja, desde la 050), no de una columna capturada. valor_total incluye las unidades aportadas; vendido y cobrado no. por_cobrar suma además lo que deben las aportadas con plan (D5).';

-- -----------------------------------------------------------------------------
-- 6. v_cobranza (cuerpo de la 009): lo recibido es solo caja; programado sin saldo_inicial
-- -----------------------------------------------------------------------------
create or replace view lectura.v_cobranza
with (security_invoker = true) as
select
  coalesce(pl.proyecto_id, pr.proyecto_id)         as proyecto_id,
  coalesce(pl.unidad_venta_id, pr.unidad_venta_id) as unidad_venta_id,
  date_trunc('month', coalesce(pl.fecha_programada, pr.fecha_recibido))::date as mes,
  coalesce(sum(pl.monto), 0)                       as programado,
  coalesce(sum(pr.monto), 0)                       as recibido,
  coalesce(sum(pr.monto), 0) - coalesce(sum(pl.monto), 0) as diferencia
from (
  select * from canonico.plan_pagos
  where conocido_hasta is null and vigente_hasta is null
    and concepto::text <> 'saldo_inicial'  -- 050: lo ya pagado al corte no es cuota mensual
) pl
full outer join (
  -- 050: sin especie ni permuta.
  select * from canonico.pagos_recibidos
  where not cancelado and coalesce(forma_pago, '') not in ('especie', 'permuta')
) pr on pr.plan_pago_id = pl.id
group by 1, 2, 3;

-- -----------------------------------------------------------------------------
-- 7. v_flujo_mensual (cuerpo de la 009): la cobranza del flujo es solo caja
-- -----------------------------------------------------------------------------
create or replace view lectura.v_flujo_mensual
with (security_invoker = true) as
with mov as (
  select proyecto_id, date_trunc('month', fecha_recibido)::date as mes,
         'cobranza'::text as concepto, monto
  from canonico.pagos_recibidos
  where not cancelado and coalesce(forma_pago, '') not in ('especie', 'permuta')  -- 050
  union all
  select proyecto_id, date_trunc('month', fecha)::date, 'egreso_operativo', -monto
  from canonico.gastos where conocido_hasta is null and vigente_hasta is null
  union all
  select proyecto_id, date_trunc('month', fecha)::date,
         case tipo when 'aportacion' then 'aportacion_capital' else 'retorno_capital' end,
         case tipo when 'aportacion' then monto else -monto end
  from canonico.movimientos_capital
  union all
  select proyecto_id, date_trunc('month', fecha)::date, 'traspaso_interno', -monto
  from canonico.traspasos_internos
  union all
  select proyecto_id, date_trunc('month', fecha)::date,
         case tipo when 'disposicion' then 'prestamo_disposicion' else 'prestamo_pago' end,
         case tipo when 'disposicion' then monto else -monto end
  from canonico.prestamo_movimientos
)
select proyecto_id, mes, concepto, sum(monto) as monto
from mov
group by 1, 2, 3;

-- -----------------------------------------------------------------------------
-- 8. v_cobranza_mensual (cuerpo de la 020): recibido solo caja; programado sin saldo_inicial
-- -----------------------------------------------------------------------------
create or replace view lectura.v_cobranza_mensual
with (security_invoker = true) as
with programado as (
  select
    proyecto_id,
    date_trunc('month', fecha_programada)::date as mes,
    sum(monto) as programado
  from canonico.plan_pagos
  where conocido_hasta is null and vigente_hasta is null
    and concepto::text <> 'saldo_inicial'  -- 050: lo ya pagado al corte no es cuota mensual
  group by 1, 2
),
recibido as (
  select
    proyecto_id,
    date_trunc('month', fecha_recibido)::date as mes,
    count(*)                                             as pagos,
    count(*) filter (where unidad_venta_id is null)       as pagos_sin_unidad,
    sum(monto)                                           as recibido,
    coalesce(sum(monto) filter (where unidad_venta_id is null), 0) as recibido_sin_unidad
  from canonico.pagos_recibidos
  where not cancelado
    and coalesce(forma_pago, '') not in ('especie', 'permuta')  -- 050
  group by 1, 2
)
select
  coalesce(r.proyecto_id, p.proyecto_id) as proyecto_id,
  coalesce(r.mes, p.mes)                 as mes,
  coalesce(r.pagos, 0)                   as pagos,
  coalesce(r.pagos_sin_unidad, 0)        as pagos_sin_unidad,
  coalesce(p.programado, 0)              as programado,
  coalesce(r.recibido, 0)                as recibido,
  coalesce(r.recibido_sin_unidad, 0)     as recibido_sin_unidad,
  coalesce(r.recibido, 0) - coalesce(p.programado, 0) as diferencia
from recibido r
full outer join programado p
  on p.proyecto_id = r.proyecto_id and p.mes = r.mes;

comment on view lectura.v_cobranza_mensual is
  'Cobranza agrupada por mes. Cada lado se agrega por su propia fecha y se unen por mes: sin join fila-a-fila no hay fan-out cuando una cuota se paga en varios abonos. `pagos_sin_unidad` y `recibido_sin_unidad` permiten señalar el pago no aplicado sin que la aplicación reste nada. Desde la 050 `recibido` es solo caja (sin especie ni permuta).';

-- -----------------------------------------------------------------------------
-- 9. v_caja_por_cuenta (cuerpo de la 044): los ingresos son solo caja
-- -----------------------------------------------------------------------------
create or replace view lectura.v_caja_por_cuenta
with (security_invoker = true) as
with ingresos_por_cuenta as (
  select cuenta_id, proyecto_id, sum(monto) as ingresos
  from canonico.pagos_recibidos
  where cuenta_id is not null
    and cancelado = false
    and coalesce(forma_pago, '') not in ('especie', 'permuta')  -- 050
  group by cuenta_id, proyecto_id
),
egresos_por_cuenta as (
  select cuenta_id, proyecto_id, sum(monto) as egresos
  from canonico.gastos
  where cuenta_id is not null
    and vigente_hasta is null
    and conocido_hasta is null
  group by cuenta_id, proyecto_id
),
capital_por_cuenta as (
  select
    cuenta_id,
    proyecto_id,
    sum(case when tipo = 'aportacion' then monto else -monto end) as capital
  from canonico.movimientos_capital
  where cuenta_id is not null
  group by cuenta_id, proyecto_id
),
cuentas_con_movimiento as (
  select cuenta_id, proyecto_id from ingresos_por_cuenta
  union
  select cuenta_id, proyecto_id from egresos_por_cuenta
  union
  select cuenta_id, proyecto_id from capital_por_cuenta
)
select
  c.organizacion_id,
  m.proyecto_id,
  c.id                            as cuenta_id,
  c.nombre                        as cuenta,
  c.tipo,
  c.banco,
  c.moneda,
  coalesce(i.ingresos, 0)         as ingresos,
  coalesce(e.egresos, 0)          as egresos,
  coalesce(i.ingresos, 0) - coalesce(e.egresos, 0) + coalesce(k.capital, 0) as saldo,
  coalesce(k.capital, 0)          as capital
from cuentas_con_movimiento m
join canonico.cuentas c on c.id = m.cuenta_id
left join ingresos_por_cuenta i on i.cuenta_id = m.cuenta_id and i.proyecto_id = m.proyecto_id
left join egresos_por_cuenta  e on e.cuenta_id = m.cuenta_id and e.proyecto_id = m.proyecto_id
left join capital_por_cuenta  k on k.cuenta_id = m.cuenta_id and k.proyecto_id = m.proyecto_id;

comment on view lectura.v_caja_por_cuenta is
  'Tesorería (task 025; capital desde la 044, task 054): ingresos, egresos, capital y saldo por cuenta y proyecto. saldo = ingresos − egresos + capital; capital = aportaciones − distribuciones − retornos, solo movimientos con cuenta. El saldo es el del banco. Desde la 050 los ingresos excluyen forma_pago especie/permuta: no es caja.';

-- -----------------------------------------------------------------------------
-- 10. v_cobranza_unidad (cuerpo de la 045): misma base que por_cobrar
-- -----------------------------------------------------------------------------
-- `avance_pct` y `diferencia` miden caja + especie; `cobrado_especie` se agrega
-- al final. Sin especie, todo es idéntico al cuerpo de la 045.
create or replace view lectura.v_cobranza_unidad
with (security_invoker = true) as
select
  u.proyecto_id,
  u.unidad_venta_id,
  u.etiqueta,
  u.estatus,
  u.cliente,
  u.precio_lista,
  u.cobrado,
  u.por_cobrar,
  u.unidades_fisicas,
  -- 050: caja + especie
  round(100.0 * (u.cobrado + coalesce(e.cobrado_especie, 0)) / nullif(u.precio_lista, 0), 2) as avance_pct,
  p.pactado_total,
  p.debia_a_hoy,
  -- 050: caja + especie
  case when p.debia_a_hoy is null then null
       else u.cobrado + coalesce(e.cobrado_especie, 0) - p.debia_a_hoy end as diferencia,
  coalesce(d.tiene_contrato, false)                        as tiene_contrato,
  -- 050: agregada al final
  coalesce(e.cobrado_especie, 0)                           as cobrado_especie
from lectura.v_unidades u
left join lateral (
  select sum(pr.monto) as cobrado_especie
  from canonico.pagos_recibidos pr
  where pr.unidad_venta_id = u.unidad_venta_id
    and not pr.cancelado
    and pr.forma_pago in ('especie', 'permuta')
) e on true
left join lateral (
  select
    sum(pl.monto)                                                     as pactado_total,
    coalesce(sum(pl.monto) filter (where pl.fecha_programada <= current_date), 0) as debia_a_hoy
  from canonico.plan_pagos pl
  where pl.unidad_venta_id = u.unidad_venta_id
    and pl.conocido_hasta is null and pl.vigente_hasta is null
  having count(*) > 0
) p on true
left join lateral (
  select true as tiene_contrato
  from ingesta.documentos d
  where d.unidad_venta_id = u.unidad_venta_id
    and d.categoria = 'documento'
  limit 1
) d on true;

comment on view lectura.v_cobranza_unidad is
  'Avance de cobro por unidad. `avance_pct` es NULL sin precio de lista —no cero— y puede pasar de 100: las unidades con sobrepago no se truncan. Desde la 045: `debia_a_hoy` (pactado vencido a current_date), `diferencia` y `pactado_total`, los tres NULL si la unidad no tiene plan de pagos vigente; `tiene_contrato` = hay PDF categoría documento en su expediente. Desde la 050: avance_pct y diferencia usan caja + especie (cobrado + cobrado_especie), la misma base que por_cobrar y que v_estado_cuenta_unidad; cobrado sigue siendo solo caja.';

-- -----------------------------------------------------------------------------
-- Privilegios (create or replace los conserva; se repiten por costumbre del repo)
-- -----------------------------------------------------------------------------
grant select on lectura.v_unidades        to authenticated, service_role;
grant select on lectura.v_inventario      to authenticated, service_role;
grant select on lectura.v_valor_proyecto  to authenticated, service_role;
grant select on lectura.v_cobranza        to authenticated, service_role;
grant select on lectura.v_flujo_mensual   to authenticated, service_role;
grant select on lectura.v_cobranza_mensual to authenticated, service_role;
grant select on lectura.v_caja_por_cuenta to authenticated, service_role;
grant select on lectura.v_cobranza_unidad to authenticated, service_role;

commit;
