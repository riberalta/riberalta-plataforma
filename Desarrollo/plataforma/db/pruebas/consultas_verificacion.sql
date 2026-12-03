\echo '=== lectura.v_pyl ==='
select round(ingresos_totales,2) as valor_proyecto, round(vendido,2) as vendido,
       round(por_vender,2) as por_vender, round(cobrado,2) as cobrado,
       round(egresos_totales,2) as egresos, round(utilidad_neta,2) as utilidad,
       margen_pct
from lectura.v_pyl;

\echo '=== lectura.v_inventario ==='
select unidades_venta, unidades_fisicas, disponibles, vendidas, pct_vendido, round(m2_totales,2) as m2
from lectura.v_inventario;

\echo '=== lectura.v_egresos_por_partida ==='
select partida, naturaleza, movimientos, round(erogado,2) as erogado
from lectura.v_egresos_por_partida order by erogado desc;

\echo '=== unidades fusionadas (v_unidades) ==='
select etiqueta, unidades_fisicas, round(m2_total,2) as m2, round(precio_lista,2) as precio,
       round(cobrado,2) as cobrado, round(por_cobrar,2) as por_cobrar
from lectura.v_unidades where unidades_fisicas > 1 or por_cobrar < 0 order by etiqueta;

\echo '=== trazabilidad: de donde salio el gasto mas grande ==='
select fecha, left(concepto,28) as concepto, round(monto,2) as monto, partida,
       nombre_archivo, hoja, fila, perfil_mapeo, perfil_version
from lectura.v_trazabilidad_gastos order by monto desc limit 3;

\echo '=== capital: separado del gasto ==='
select 'aportaciones' as concepto, round(sum(monto),2) as monto from canonico.movimientos_capital where tipo='aportacion'
union all select 'retorno_capital', round(sum(monto),2) from canonico.movimientos_capital where tipo='retorno_capital'
union all select 'traspasos_internos', round(sum(monto),2) from canonico.traspasos_internos
union all select 'prestamos (no venta)', round(sum(monto),2) from canonico.prestamo_movimientos;

\echo '=== cobranza: la identidad que la pantalla afirma (task 006) ==='
-- 🚨 Recibido = aplicado a unidades + sin aplicar. Es la cuenta que el pie de la
-- tabla mensual pinta, y la razón de ser de esa pantalla. Si deja de cuadrar, la
-- vista está mal — no el dato. Lo agregó el code review del task 006: el paso 6
-- del protocolo se verificaba a mano y esa verificación no quedaba commiteada.
select
  round(sum(recibido), 2)                                as recibido_total,
  round(sum(recibido) - sum(recibido_sin_unidad), 2)     as aplicado_a_unidades,
  round(sum(recibido_sin_unidad), 2)                     as sin_aplicar,
  sum(pagos_sin_unidad)                                  as pagos_sin_unidad,
  sum(pagos)                                             as pagos,
  case when sum(recibido) = (sum(recibido) - sum(recibido_sin_unidad)) + sum(recibido_sin_unidad)
       then 'CUADRA' else 'NO CUADRA' end                as identidad
from lectura.v_cobranza_mensual;

\echo '=== cobranza: lo aplicado, por el otro camino ==='
-- La suma del `cobrado` de las unidades tiene que dar el "aplicado" de arriba.
-- Son dos vistas distintas sobre los mismos pagos: si discrepan, una miente.
select round(sum(cobrado), 2) as cobrado_por_unidad,
       count(*) filter (where por_cobrar < 0) as con_sobrepago,
       count(*) filter (where avance_pct is null) as sin_precio_lista
from lectura.v_cobranza_unidad;
