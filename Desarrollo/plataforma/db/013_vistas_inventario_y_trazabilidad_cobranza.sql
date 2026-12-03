-- =============================================================================
-- 013 · Tres vistas para el inventario y el detalle de unidad
-- =============================================================================
-- Ejecuta la sección 7 del task 005. **No mueve un solo dato**: son tres
-- vistas, y las cifras de la compuerta de validación no pueden cambiar. Correrla
-- antes y después sirve precisamente para probarlo.
--
-- El cuarto cambio que ese task listaba —reescribir `terceros_lectura` para
-- cerrar la fuga de PII entre proyectos— **ya no está aquí**: viajó en la 011,
-- que partió las políticas `for all`, y se aplicó en producción el 7-ago-2026.
--
-- Las tres van con `security_invoker` como todas las de `lectura`: se ejecutan
-- con los permisos de quien consulta y heredan RLS. Sin eso una vista sería un
-- túnel para saltarse el alcance por proyecto.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Trazabilidad de cobranza
-- -----------------------------------------------------------------------------
-- Espeja a `v_trazabilidad_gastos` columna por columna sobre
-- `canonico.pagos_recibidos`, que ya guarda `documento_id`, `perfil_id`,
-- `fuente_ref` y `business_key`. Cierra la pregunta abierta 1 de
-- `wireframe.md:1156-1161` y deja que la Fase 3 reutilice el mismo componente.
--
-- ⚠️ Todos los joins son `left`, y es deliberado. `v_trazabilidad_gastos` usa
-- `join` a `partidas`, y eso hace que un gasto cuya partida no sea visible
-- desaparezca de la trazabilidad sin dejar rastro: no da null, da una suma
-- menor. Aquí importa más: `unidad_venta_id` **es nullable a propósito**
-- —`006_dinero.sql:185` documenta los cobros que llegan como "General" o
-- "Averiguar"— y hoy hay uno de $1,000,000.00 en esa situación. Con `join`
-- interno, el pago que más falta hace rastrear sería justo el invisible.
create view lectura.v_trazabilidad_cobranza
with (security_invoker = true) as
select
  pr.id                          as pago_id,
  pr.proyecto_id,
  pr.unidad_venta_id,
  uv.etiqueta                    as unidad,
  pr.fecha_recibido              as fecha,
  pr.concepto::text              as concepto,
  pr.monto,
  t.nombre                       as cliente,
  pr.origen,
  d.nombre_archivo,
  pr.fuente_ref ->> 'hoja'       as hoja,
  pr.fuente_ref ->> 'fila'       as fila,
  pm.nombre                      as perfil_mapeo,
  pm.version                     as perfil_version,
  pr.business_key
from canonico.pagos_recibidos pr
left join canonico.unidades_venta uv on uv.id = pr.unidad_venta_id
left join canonico.terceros t        on t.id  = pr.cliente_id
left join ingesta.documentos d       on d.id  = pr.documento_id
left join ingesta.perfiles_mapeo pm  on pm.id = pr.perfil_id
where not pr.cancelado;

comment on view lectura.v_trazabilidad_cobranza is
  'De cada cobro, el archivo, la hoja y el renglón. Excluye cancelados, igual que v_cobranza: existe para explicar las cifras que están en pantalla, y esas no los cuentan. Los pagos sin unidad asignada SÍ aparecen, con `unidad` en null.';

-- -----------------------------------------------------------------------------
-- 2. Composición de la unidad de venta
-- -----------------------------------------------------------------------------
-- Una fila por unidad física, con los totales de su unidad de venta calculados
-- como funciones de ventana. **Los totales viven en la vista justamente para
-- que el componente no los sume**, que es la regla 2 del proyecto: ninguna
-- métrica se calcula en la aplicación.
--
-- Resuelve las unidades fusionadas —PB-03 y PB-04, PH-03 y PH-04— sin aplanar:
-- aplanarlas pierde los m² o duplica el contrato.
create view lectura.v_unidad_composicion
with (security_invoker = true) as
select
  uvc.unidad_venta_id,
  uv.proyecto_id,
  u.id                                                    as unidad_id,
  u.etiqueta,
  u.tipo::text                                            as tipo,
  u.nivel,
  u.m2_interior,
  u.m2_exterior,
  coalesce(u.m2_interior, 0) + coalesce(u.m2_exterior, 0) as m2_unidad,
  count(*)      over (partition by uvc.unidad_venta_id)   as unidades_fisicas,
  sum(u.m2_interior) over (partition by uvc.unidad_venta_id) as m2_interior_total,
  sum(u.m2_exterior) over (partition by uvc.unidad_venta_id) as m2_exterior_total,
  sum(coalesce(u.m2_interior, 0) + coalesce(u.m2_exterior, 0))
      over (partition by uvc.unidad_venta_id)             as m2_total
from canonico.unidad_venta_componente uvc
join canonico.unidades_venta uv on uv.id = uvc.unidad_venta_id
join canonico.unidades u        on u.id  = uvc.unidad_id;

comment on view lectura.v_unidad_composicion is
  'Una fila por unidad física. Los totales por unidad de venta vienen como funciones de ventana para que ningún componente los sume.';

-- -----------------------------------------------------------------------------
-- 3. `precio_m2_ponderado` en v_inventario
-- -----------------------------------------------------------------------------
-- La banda de totales del wireframe lo pide y ninguna vista lo daba. Dividir
-- `valor_total` entre `m2_totales` en el componente sería calcular en la
-- aplicación, que es exactamente lo que la regla 2 prohíbe.
--
-- `create or replace view` exige repetir la definición completa y solo permite
-- agregar columnas al final; por eso va el cuerpo entero y no un `alter`.
create or replace view lectura.v_inventario
with (security_invoker = true) as
select
  proyecto_id,
  count(*)                                                       as unidades_venta,
  sum(unidades_fisicas)                                          as unidades_fisicas,
  count(*) filter (where estatus = 'disponible')                 as disponibles,
  count(*) filter (where estatus = 'apartada')                   as apartadas,
  count(*) filter (where estatus in ('vendida','escriturada','finiquitada')) as vendidas,
  round(
    100.0 * count(*) filter (where estatus in ('vendida','escriturada','finiquitada'))
    / nullif(count(*), 0), 2
  )                                                              as pct_vendido,
  sum(m2_total)                                                  as m2_totales,
  -- `nullif` en el divisor: sin m² capturados el resultado es null —"no
  -- disponible"— y no un cero que se leería como "el metro cuadrado vale cero".
  round(sum(precio_lista) / nullif(sum(m2_total), 0), 2)         as precio_m2_ponderado
from lectura.v_unidades
group by proyecto_id;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
-- Mismo patrón de `010_grants.sql`. `v_inventario` ya los tenía; las dos vistas
-- nuevas no, y sin esto la aplicación las vería como inexistentes.
grant select on lectura.v_trazabilidad_cobranza to authenticated;
grant select on lectura.v_unidad_composicion    to authenticated;
grant select on lectura.v_trazabilidad_cobranza to service_role;
grant select on lectura.v_unidad_composicion    to service_role;

commit;
