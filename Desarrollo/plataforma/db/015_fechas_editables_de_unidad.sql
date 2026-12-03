-- =============================================================================
-- 015 · Las dos fechas de la unidad, editables desde la aplicación
-- =============================================================================
-- Ejecuta la Decisión 9 del task 005. Es la migración que habilita **la primera
-- escritura de la aplicación**: todo lo construido hasta hoy lee.
--
-- Una unidad se vende un día y se escritura uno o dos años después. Hoy las 30
-- unidades de Ahuehuetes tienen las dos fechas en null —incluidas las 12 que ya
-- están `escriturada`—, así que el cliente tiene que poder entrar y decir "ya se
-- escrituró esta" sin esperar a que llegue un Excel.
--
-- **No reescribe una sola fila.** Agrega una columna nullable y agrega una
-- columna al final de una vista. Las cifras de la compuerta de validación no
-- pueden moverse, y correrla antes y después sirve para probarlo.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Quién capturó la fecha
-- -----------------------------------------------------------------------------
-- `canonico.unidades_venta` ya tenía `actualizado_en`, que mantiene el trigger
-- `t_unidades_venta_actualizado` (`004:202`), pero no tenía autor. La regla 3
-- del proyecto pide que todo hecho guarde de dónde salió, y una fecha tecleada
-- a mano sin autor es una afirmación sin firma.
--
-- ⚠️ **Sin trigger, a propósito.** La asigna la Server Action con el usuario en
-- sesión. Un trigger que hiciera `new.actualizado_por := auth.uid()` se
-- dispararía también en la carga del ETL, que corre con `service_role` y sin
-- sesión: sembraría nulos indistinguibles de "nadie lo tocó" en filas que sí
-- tocó la ingesta, que es peor que no tener la columna.
--
-- `on delete set null` y no `restrict`: dar de baja a un usuario no puede
-- bloquear el borrado de su registro ni, peor, quedar impedido por una unidad
-- que capturó hace un año. Se pierde el nombre, no el hecho de que se capturó
-- a mano — eso lo sigue diciendo `actualizado_en`.
alter table canonico.unidades_venta
  add column actualizado_por uuid references canonico.usuarios(id) on delete set null;

comment on column canonico.unidades_venta.actualizado_por is
  'Quién tocó la fila desde la aplicación. Null = la escribió la ingesta, que corre sin sesión. Lo asigna la Server Action, no un trigger.';

-- -----------------------------------------------------------------------------
-- 2. `fecha_escritura` en la capa de lectura
-- -----------------------------------------------------------------------------
-- La columna existe en la tabla desde la 004 y **ninguna vista de `lectura` la
-- expone**. Sin esto el bloque VENTA del detalle no puede mostrar la mitad de
-- lo que la Decisión 3 le exige, ni releer lo que acaba de guardar.
--
-- `create or replace view` exige repetir la definición completa y **solo
-- permite agregar columnas al final**. Aquí eso no es una molestia sino la
-- única salida: de `v_unidades` cuelgan `v_inventario` y `v_valor_proyecto`, y
-- un `drop … cascade` se las llevaría consigo. La columna nueva va después de
-- `por_cobrar` y el resto del cuerpo queda letra por letra como lo dejó la 009.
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
  uv.precio_lista - coalesce(c.cobrado, 0)      as por_cobrar,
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
  select sum(pr.monto) as cobrado
  from canonico.pagos_recibidos pr
  where pr.unidad_venta_id = uv.id and not pr.cancelado
) c on true;

comment on view lectura.v_unidades is
  'unidades_fisicas > 1 marca las unidades fusionadas (PB-03 y PB-04, PH-03 y PH-04). Las dos fechas son capturables desde el detalle de unidad: hoy están en null en las 30.';

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
-- `create or replace view` **conserva** los privilegios, a diferencia de
-- `drop` + `create`. Se repiten de todos modos porque son baratos y porque el
-- síntoma de que falten es una vista que se comporta como inexistente, no un
-- error legible. La columna nueva de `unidades_venta` no necesita grant: los
-- privilegios de la 010 son por tabla, no por columna.
grant select on lectura.v_unidades to authenticated;
grant select on lectura.v_unidades to service_role;

commit;
