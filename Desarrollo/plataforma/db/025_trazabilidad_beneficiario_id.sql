-- =============================================================================
-- 025 · `beneficiario_id` y `contrato_id` en la trazabilidad de gastos
-- =============================================================================
-- Sale del task 020, Fase 2.6. **Dos columnas y nada más**: no crea tablas, no
-- mueve un solo dato y las dos ya existen en `canonico.gastos`. La compuerta de
-- validación tiene que dar idéntica antes y después, y correrla las dos veces es
-- precisamente lo que lo prueba.
--
-- -----------------------------------------------------------------------------
-- 🚨 Por qué el NOMBRE del beneficiario no alcanza, y no es una cuestión de estilo
-- -----------------------------------------------------------------------------
-- La 016 agregó `beneficiario` a esta vista —el nombre del tercero— y con eso la
-- trazabilidad puede decir a quién se le pagó cada movimiento. Lo que no puede
-- es lo contrario: dado un contratista, traer **sus** pagos. Para eso haría
-- falta filtrar por texto.
--
-- Y aquí filtrar por texto **fusiona terceros distintos, y está medido**. Estos
-- tres son filas separadas de `canonico.terceros` y las tres tienen gastos
-- propios (producción, 13-ago-2026):
--
--     Honorarios CI Banco             4 pagos   $1,988,325.80
--     Honorarios CI Banco 3122        5 pagos   $1,280,800.00
--     Honorarios CI Banco 3123        8 pagos   $1,804,800.00
--
-- Un `like 'Honorarios CI Banco%'` devuelve **17 pagos por $5,073,925.80** donde
-- el catálogo, que agrupa por id, dice $1,988,325.80 para el primero. Dos
-- pantallas del mismo producto contradiciéndose por 2.5×, producido por el
-- código. El id no tiene ese problema: tres filas distintas siguen siendo tres.
--
-- Y el catálogo de este cliente está lleno de nombres así porque además hay
-- **terceros duplicados**: `Jorge Arozarena Meldahl` ←→ `Jorge Manuel Arozarena
-- Meldahl`, `Carlos Schatz` ←→ `Carlos Schatz Zaga`, `Josef Schatz` ←→ `Josef
-- Schatz Rapaport`, `Desarrolladora AHE` ←→ `AHE`. **Ninguno tiene RFC**, así
-- que no hay llave de negocio con la que deduplicarlos, y `nombre_norm` tampoco
-- ayuda porque las cadenas son distintas.
--
-- ⚠️ Precisión que costó medirla: el par Arozarena **hoy no se fusionaría** por
-- nombre, porque solo una de las dos filas tiene gastos —los $7,000,000.00 de la
-- otra son capital comprometido, que no entra en esta vista—. Sirve para
-- explicar el descuadre de `lectura.v_capital`, no como ejemplo de este riesgo.
-- El ejemplo real es CI Banco.
--
-- Es además la regla que este repo ya tenía escrita para las partidas (016):
-- ningún nombre del catálogo del cliente se escribe en una consulta.
--
-- -----------------------------------------------------------------------------
-- Por qué `contrato_id` va en la MISMA migración
-- -----------------------------------------------------------------------------
-- La Fase 3 del task 020 asigna a mano el contrato de **75 pagos históricos**
-- —39 de Constructora Orix, 15 de Arozarena, 21 de Tabique—, y sin esta columna
-- la pantalla no puede distinguir el pago que ya se asignó del que falta. Serían
-- dos migraciones sobre la misma vista en la misma semana, y la segunda tendría
-- que volver a reproducir la definición entera.
--
-- -----------------------------------------------------------------------------
-- El procedimiento, que no es negociable
-- -----------------------------------------------------------------------------
-- `create or replace view` **agregando las columnas AL FINAL**. Postgres no
-- admite otra cosa sobre una vista existente: ni reordenar, ni cambiar tipos, ni
-- insertar en medio. Hay que reproducir la definición completa —la que dejó la
-- 016, verificada contra `pg_get_viewdef` de producción el 13-ago-2026— y añadir
-- las dos después.
--
-- Verificado el mismo día: **hoy no cuelga ninguna vista de ésta** (cero filas
-- en `pg_depend`), así que un `drop … cascade` también funcionaría. Se usa
-- `create or replace` igual, por dos razones: conserva los privilegios —un
-- `drop` + `create` los pierde y el síntoma es una vista que se comporta como
-- inexistente, no un error legible— y no depende de que ese cero siga siendo
-- cero el día que alguien lea este archivo.
-- =============================================================================

begin;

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
  -- Agregadas por la 016.
  g.partida_id,
  t.nombre                    as beneficiario,
  -- Agregadas por la 025, al final porque `create or replace` no admite otra
  -- posición.
  --
  -- `beneficiario_id` es nulo en los 22 movimientos que no lo traen, igual que
  -- `beneficiario`. Es el mismo hecho dicho de dos formas y por eso van juntas:
  -- si alguna vez discreparan, sería que el `left join` cambió.
  g.beneficiario_id,
  -- Nulo es lo normal: la inmensa mayoría de los gastos no son de obra. Un
  -- `contrato_id` nulo dice "este pago todavía no está asignado a un contrato",
  -- que es justo lo que la pantalla de asignación necesita poder preguntar.
  g.contrato_id
from canonico.gastos g
join canonico.partidas p on p.id = g.partida_id
left join ingesta.documentos d      on d.id  = g.documento_id
left join ingesta.perfiles_mapeo pm on pm.id = g.perfil_id
left join canonico.terceros t       on t.id  = g.beneficiario_id
where g.conocido_hasta is null and g.vigente_hasta is null;

comment on view lectura.v_trazabilidad_gastos is
  'De cada gasto, el archivo, la hoja y el renglón. `partida_id` permite filtrar por partida sin escribir su nombre en el código, y `beneficiario_id` hace lo mismo con el contratista — que además es obligatorio y no cómodo: hay terceros duplicados sin RFC y filtrar por nombre los fusionaría. `contrato_id` nulo significa que el pago no está asignado a ningún contrato.';

-- `create or replace view` **conserva** los privilegios, a diferencia de `drop` +
-- `create`. Se repiten porque son baratos y porque el síntoma de que falten es
-- una vista que se comporta como inexistente, no un error legible.
grant select on lectura.v_trazabilidad_gastos to authenticated;
grant select on lectura.v_trazabilidad_gastos to service_role;

commit;
