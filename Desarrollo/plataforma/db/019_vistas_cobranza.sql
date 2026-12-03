-- =============================================================================
-- 019 · Las dos vistas de la página de cobranza
-- =============================================================================
-- Ejecuta la Decisión 1 del task 006. **No mueve un solo dato**: son dos vistas
-- nuevas, y las cifras de la compuerta de validación no pueden cambiar. Correrla
-- antes y después sirve precisamente para probarlo.
--
-- Las dos son `create view` y no `create or replace`: no existían, así que no
-- hay dependientes que romper.
--
-- -----------------------------------------------------------------------------
-- 🚨 Por qué agrupa SQL y no la aplicación
-- -----------------------------------------------------------------------------
-- `v_cobranza` agrupa por `(proyecto_id, unidad_venta_id, mes)`: 205 renglones.
-- La tabla de la pantalla agrupa **solo por mes**, y sumar esos 205 en el
-- componente es el `reduce()` que la regla 2 del proyecto prohíbe.
--
-- Desde el task 008 existe `agregarEn()` en `lib/db/alcance.ts`, que cuenta y
-- suma en Postgres — pero **no agrupa**. Agrupar sigue siendo trabajo de una
-- vista, que es lo que este proyecto contesta siempre que hace falta un número
-- nuevo.
--
-- -----------------------------------------------------------------------------
-- 🚨 Las dos exponen `proyecto_id`, y eso es requisito duro
-- -----------------------------------------------------------------------------
-- Desde el task 019 la frontera entre inquilinos vive en `lib/db/alcance.ts`, y
-- `seleccionarDe()` acota las vistas de `lectura` **por `proyecto_id`**. Una
-- vista de `lectura` sin esa columna no se puede consultar desde la aplicación:
-- no es que quede sin acotar, es que la puerta no compila.
--
-- `security_invoker` se conserva por consistencia con las otras 13. Con la
-- conexión de la aplicación —rol `postgres`, `rolbypassrls`— no filtra nada; lo
-- que filtra es la puerta. Se deja porque las políticas siguen aplicadas (la 018
-- está escrita y sin aplicar) y porque quitarlo sería una decisión aparte.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Cobranza por mes, con el pago sin unidad como columna
-- -----------------------------------------------------------------------------
-- ⚠️ **`pagos_sin_unidad` y `recibido_sin_unidad` son el corazón de este task.**
--
-- Hay un pago de $1,000,000.00 del 21-feb-2024 que no está aplicado a ninguna
-- unidad: la carga histórica lo trae con `Departamento='Averiguar'`
-- (`BD_Ingresos` fila 241, `business_key = ingresos:240`). Por eso el dashboard
-- dice $227,393,628.03 de cobrado y la cobranza suma $228,393,628.03.
--
-- La pantalla tiene que **señalarlo**, no esconderlo, y tiene que hacerlo sin
-- que la aplicación reste nada. Con estas dos columnas el renglón explícito y el
-- pie de reconciliación salen del dato:
--
--   recibido total = aplicado a unidades + sin aplicar
--
-- La alternativa era una vista aparte —la `012`, reservada para eso y nunca
-- escrita—. Sale más barato y más honesto aquí: el mes que tiene el descuadre lo
-- lleva en su propio renglón, no en otra consulta que alguien tenga que cruzar.
--
-- `plan_pagos` va en `full outer join` igual que en `v_cobranza`: hoy no hay
-- ninguno cargado, así que `programado` sale 0 y la pantalla se colapsa sola a
-- "Mes · Pagos · Recibido". El día que la contadora suba el plan, la vista ya lo
-- agrega y la pantalla cambia sin tocar código. Eso distingue un estado vacío
-- diseñado de uno parchado.
-- -----------------------------------------------------------------------------
create view lectura.v_cobranza_mensual
with (security_invoker = true) as
select
  coalesce(pl.proyecto_id, pr.proyecto_id) as proyecto_id,
  date_trunc('month', coalesce(pl.fecha_programada, pr.fecha_recibido))::date as mes,
  -- El conteo real de pagos del mes, que ninguna vista daba: contar renglones de
  -- `v_cobranza` cuenta pares unidad-mes, no pagos.
  count(pr.id)                                                as pagos,
  count(pr.id) filter (where pr.unidad_venta_id is null)      as pagos_sin_unidad,
  coalesce(sum(pl.monto), 0)                                  as programado,
  coalesce(sum(pr.monto), 0)                                  as recibido,
  coalesce(
    sum(pr.monto) filter (where pr.unidad_venta_id is null), 0
  )                                                           as recibido_sin_unidad,
  coalesce(sum(pr.monto), 0) - coalesce(sum(pl.monto), 0)     as diferencia
from (
  select * from canonico.plan_pagos
  where conocido_hasta is null and vigente_hasta is null
) pl
full outer join (
  select * from canonico.pagos_recibidos where not cancelado
) pr on pr.plan_pago_id = pl.id
group by 1, 2;

comment on view lectura.v_cobranza_mensual is
  'Cobranza agrupada por mes. `pagos_sin_unidad` y `recibido_sin_unidad` existen para que la pantalla pueda señalar el pago no aplicado sin que la aplicación reste nada: recibido = aplicado + sin aplicar.';

-- -----------------------------------------------------------------------------
-- 2. Avance de cobro por unidad
-- -----------------------------------------------------------------------------
-- Cuelga de `v_unidades`, que ya trae `cobrado` y `por_cobrar`. Lo único que
-- agrega es `avance_pct`, y existe **porque la pantalla lo pide y ninguna vista
-- lo da**: la alternativa era dividir en el componente, o sea calcular una cifra
-- financiera en TypeScript.
--
-- ⚠️ Dos cosas que el `round()` no puede decidir solo:
--
-- - **`nullif(precio_lista, 0)`** — sin precio no hay proporción que calcular, y
--   el resultado es NULL, no cero. Un avance de 0 % sobre una unidad sin precio
--   afirmaría que no se ha cobrado nada, cuando lo que pasa es que no se sabe.
-- - **No se acota a 100.** Cinco unidades tienen `por_cobrar` negativo —la mayor,
--   P1-05, con −$7,249,469.00—: eso es **sobrepago**, no deuda, y truncar el
--   avance a 100 % lo escondería. La pantalla lo pinta como sobrepago; la vista
--   solo tiene que no mentir.
-- -----------------------------------------------------------------------------
create view lectura.v_cobranza_unidad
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
  round(100.0 * u.cobrado / nullif(u.precio_lista, 0), 2) as avance_pct
from lectura.v_unidades u;

comment on view lectura.v_cobranza_unidad is
  'Avance de cobro por unidad. `avance_pct` es NULL sin precio de lista —no cero— y puede pasar de 100: las unidades con sobrepago no se truncan.';

-- -----------------------------------------------------------------------------
-- 3. Privilegios
-- -----------------------------------------------------------------------------
-- `010_grants.sql` deja `alter default privileges in schema lectura grant select
-- on tables to authenticated`, así que estas vistas nacen con permiso si las crea
-- el mismo rol. Se otorga igual: es idempotente y evita un "permission denied"
-- en producción por un detalle de rol.
--
-- ⚠️ Y se otorga **aunque la 017 ya le haya quitado `usage` sobre el esquema** a
-- `authenticated`. No es contradicción: sin `usage` el grant no sirve de nada, y
-- si algún día se revierte la 017, estas dos vistas quedan como las otras 13 en
-- vez de ser la excepción que nadie recuerda.
-- -----------------------------------------------------------------------------
grant select on lectura.v_cobranza_mensual to authenticated;
grant select on lectura.v_cobranza_unidad  to authenticated;
grant select on lectura.v_cobranza_mensual to service_role;
grant select on lectura.v_cobranza_unidad  to service_role;

commit;
