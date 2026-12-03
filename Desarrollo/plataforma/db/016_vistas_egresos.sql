-- =============================================================================
-- 016 · Dos columnas para la página de egresos
-- =============================================================================
-- Ejecuta las Decisiones 1 y 4 del task 007. **No mueve un solo dato**: son dos
-- vistas, y las cifras de la compuerta de validación no pueden cambiar. Correrla
-- antes y después sirve precisamente para probarlo.
--
-- Las dos van por `create or replace view` agregando la columna **al final**,
-- que es lo único que Postgres admite sobre una vista con dependientes. De
-- `v_egresos_por_partida` cuelga `v_pyl` —que suma su `erogado` para el bloque
-- de egresos del P&L—, así que soltarla obligaría a reconstruir media capa de
-- lectura por dos columnas.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. El porcentaje del total, en la vista
-- -----------------------------------------------------------------------------
-- `wireframe.md:939` afirmaba que el "% del total" salía de esta misma vista.
-- No salía: devolvía siete columnas y ninguna era un porcentaje. Las dos
-- salidas eran un `reduce()` sobre once filas dentro del componente o una
-- columna aquí, y **la regla 2 del proyecto no admite la primera**: ninguna
-- métrica se computa en la aplicación.
--
-- Va como función de ventana sobre `proyecto_id` para que cada renglón traiga su
-- proporción sin que nadie tenga que sumar los once. El `nullif` en el divisor
-- no es adorno: un proyecto cuyos gastos sumaran cero daría división entre cero,
-- y lo que corresponde ahí es null —"no hay proporción que calcular"— y no un
-- error ni un cero.
create or replace view lectura.v_egresos_por_partida
with (security_invoker = true) as
select
  g.proyecto_id,
  p.id            as partida_id,
  p.codigo,
  p.nombre        as partida,
  p.naturaleza,
  count(*)        as movimientos,
  sum(g.monto)    as erogado,
  round(
    100.0 * sum(g.monto)
    / nullif(sum(sum(g.monto)) over (partition by g.proyecto_id), 0),
    2
  )               as pct_del_total
from canonico.gastos g
join canonico.partidas p on p.id = g.partida_id
where g.conocido_hasta is null
  and g.vigente_hasta  is null
group by g.proyecto_id, p.id, p.codigo, p.nombre, p.naturaleza;

comment on view lectura.v_egresos_por_partida is
  'Egresos agrupados por partida. `pct_del_total` es la proporción de cada partida sobre el total del proyecto, calculada aquí para que ningún componente sume los once renglones.';

-- -----------------------------------------------------------------------------
-- 2. Con qué filtrar, y a quién se le pagó
-- -----------------------------------------------------------------------------
-- `partida_id`: sin él, abrir una partida y pedir sus movimientos obligaría a
-- filtrar por el **nombre** de la partida. Además de frágil, rompería la regla
-- del task: el catálogo lo construye el ETL desde el Excel del cliente, así que
-- ningún nombre de partida se escribe nunca en el código —un
-- `where partida = 'Obra'` revienta con el cliente dos—.
--
-- `beneficiario`: la columna ya vive en `canonico.gastos` y **trae dato en 433
-- de los 455 movimientos**, así que no es un hueco con nombre bonito. Va por
-- `left join` porque los otros 22 no lo tienen y un `join` interno los
-- desaparecería de la trazabilidad sin dejar rastro: no daría null, daría una
-- suma menor. Es el mismo error que la 013 evitó en la trazabilidad de cobranza.
--
-- El `join` a `partidas` se queda **interno**, como estaba. Cambiarlo sería
-- alterar qué filas devuelve la vista, y esta migración no cambia cifras.
create or replace view lectura.v_trazabilidad_gastos
with (security_invoker = true) as
select
  g.id                        as gasto_id,
  g.proyecto_id,
  g.fecha,
  g.concepto,
  g.monto,
  p.nombre                    as partida,
  g.origen,
  d.nombre_archivo,
  g.fuente_ref ->> 'hoja'     as hoja,
  g.fuente_ref ->> 'fila'     as fila,
  pm.nombre                   as perfil_mapeo,
  pm.version                  as perfil_version,
  g.business_key,
  -- Agregadas por la 016, al final porque `create or replace` no admite otra
  -- posición.
  g.partida_id,
  t.nombre                    as beneficiario
from canonico.gastos g
join canonico.partidas p on p.id = g.partida_id
left join ingesta.documentos d      on d.id  = g.documento_id
left join ingesta.perfiles_mapeo pm on pm.id = g.perfil_id
left join canonico.terceros t       on t.id  = g.beneficiario_id
where g.conocido_hasta is null and g.vigente_hasta is null;

comment on view lectura.v_trazabilidad_gastos is
  'De cada gasto, el archivo, la hoja y el renglón. `partida_id` permite filtrar por partida sin escribir su nombre en el código. `beneficiario` es null en los movimientos que no lo traen, no una cadena vacía.';

-- -----------------------------------------------------------------------------
-- 3. Los proveedores, visibles para quien alcanza el gasto
-- -----------------------------------------------------------------------------
-- 🚨 **Esto no estaba previsto y lo encontró la prueba de aislamiento**, no la
-- lectura del código. Medido sobre la carga completa, con las dos sesiones:
--
--   | Sesión                     | Ve el beneficiario |
--   |----------------------------|-------------------:|
--   | supervisor (owner/admin)   |         433 de 433 |
--   | usuario (editor)           |           2 de 433 |
--
-- `terceros_lectura` tenía tres ramas —personal interno, compradores de
-- proyectos visibles, inversionistas de proyectos visibles— y **los proveedores
-- no estaban en ninguna**. La 011 estrechó `es_personal_interno()` a owner/admin
-- a propósito, para cerrar la fuga de PII de compradores entre proyectos; fue
-- correcto, y el efecto lateral sobre proveedores nadie lo notó porque hasta hoy
-- ninguna pantalla los pedía. Los 2 que sí veía son proveedores que además son
-- compradores, así que entraban por la rama de compradores.
--
-- Sin esta rama, la columna de proveedor saldría vacía en 431 de 433
-- movimientos **para la contadora**, indistinguible de "este gasto no tiene
-- proveedor": un null producido por permisos leyéndose como un hecho del
-- negocio, que es justo lo que este proyecto no puede permitirse. Y sería
-- invisible en la demo, porque ahí se entra como owner.
--
-- La rama nueva es **simétrica a la de compradores** y va acotada por
-- `proyectos_visibles()`, así que **no reabre nada de lo que cerró la 011**:
-- quien alcanza el gasto alcanza a quien se le pagó, y nadie más.
--
-- Va dentro de la misma transacción que todo lo demás: reemplazar una política
-- deja una ventana entre el `drop` y el `create`, y en esa ventana `terceros`
-- se queda sin política de lectura.
drop policy terceros_lectura on canonico.terceros;

create policy terceros_lectura on canonico.terceros
  for select using (
    organizacion_id = canonico.org_actual()
    and (
      canonico.es_personal_interno()
      or exists (
        select 1 from canonico.unidades_venta uv
        where uv.cliente_id = terceros.id
          and uv.proyecto_id in (select canonico.proyectos_visibles())
      )
      or exists (
        select 1 from canonico.inversionistas i
        where i.tercero_id = terceros.id
          and i.proyecto_id in (select canonico.proyectos_visibles())
      )
      -- Agregada por la 016. Ver la nota de arriba.
      or exists (
        select 1 from canonico.gastos g
        where g.beneficiario_id = terceros.id
          and g.proyecto_id in (select canonico.proyectos_visibles())
      )
    )
  );

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
-- `create or replace view` **conserva** los privilegios, a diferencia de
-- `drop` + `create`. Se repiten porque son baratos y porque el síntoma de que
-- falten es una vista que se comporta como inexistente, no un error legible.
grant select on lectura.v_egresos_por_partida  to authenticated;
grant select on lectura.v_trazabilidad_gastos  to authenticated;
grant select on lectura.v_egresos_por_partida  to service_role;
grant select on lectura.v_trazabilidad_gastos  to service_role;

commit;
