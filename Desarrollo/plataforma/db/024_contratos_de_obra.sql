-- =============================================================================
-- 024 · Contratos de obra: el compromiso, y a quién se le ha pagado
-- =============================================================================
-- Sale del task 020. Una tabla, una columna nulable y dos vistas.
--
-- **No mueve un solo peso de `canonico`.** La compuerta de validación tiene que
-- dar idéntica antes y después, y correrla las dos veces es precisamente la
-- prueba de que así fue.
--
-- -----------------------------------------------------------------------------
-- Qué pregunta contesta que hoy no se puede contestar
-- -----------------------------------------------------------------------------
-- La plataforma sabe cuánto se gastó **por partida** y puede rastrear cada
-- movimiento hasta su celda de origen. Lo que no sabe es lo primero que pregunta
-- un desarrollador: **¿a quién le estoy pagando, cuánto le falta, y va conforme
-- a lo que firmamos?**
--
-- La mitad de esa respuesta ya está en la base y nadie la ha agregado nunca:
-- `canonico.gastos.beneficiario_id` trae dato en **433 de 455** movimientos
-- vigentes, y `lectura.v_trazabilidad_gastos` es la única vista que lo expone
-- —movimiento por movimiento, sin agregar—. De ahí `v_proveedores`.
--
-- La otra mitad —cuánto se contrató— no existe en ninguna parte. De ahí
-- `contratos_obra`.
--
-- -----------------------------------------------------------------------------
-- 🚨 Bitemporal desde el día uno, y no es adorno
-- -----------------------------------------------------------------------------
-- Es cómo se modelan las **órdenes de cambio**, que en obra son la regla y no la
-- excepción. Un contrato que sube de $70M a $77M **no es un `update`**: es
-- cerrar la versión y abrir otra. Si fuera un `update`, la pregunta *"¿contra
-- qué monto veníamos midiendo el avance en marzo?"* dejaría de tener respuesta
-- en el momento exacto en que alguien la necesita para una reclamación.
--
-- Mismo juego de columnas que `canonico.gastos` y `canonico.presupuesto`, y el
-- mismo único parcial: se escribe igual porque es el mismo patrón, no porque se
-- copie sin leer.
--
-- ⚠️ **`contratos_obra_vigente_uk` es un índice PARCIAL**, como
-- `gastos_vigente_uk`. Consecuencia que ya mordió una vez en este repo: un
-- `on conflict do nothing` **no se dispara** contra un único parcial salvo que
-- la sentencia repita exactamente el mismo predicado. Quien escriba una carga
-- idempotente de contratos tiene que saberlo.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. El estatus, como enum y no como fecha derivada
-- -----------------------------------------------------------------------------
-- 🚨 **El estatus es un hecho declarado, no algo que se deduzca del calendario.**
-- Un contrato cuya `fecha_fin_pactada` ya pasó pero que no está finiquitado
-- sigue vivo, y uno cancelado en marzo no revive porque su fecha de fin sea de
-- diciembre. Derivarlo de fechas daría la respuesta equivocada en los dos casos.
--
-- Va como enum y no como `check` —al revés que `corridas.paso` de la 021— porque
-- aquí la lista **no va a cambiar mientras se escribe la pantalla**: son los tres
-- estados del ciclo de un contrato y llevan siglos siendo tres. El argumento de
-- la 021 (quitar un valor de un enum es irreversible) aplica a listas en
-- movimiento; ésta no lo está.
create type canonico.estatus_contrato as enum (
  'vigente', 'terminado', 'cancelado'
);

-- -----------------------------------------------------------------------------
-- 2. `canonico.contratos_obra` — el compromiso
-- -----------------------------------------------------------------------------
-- ⚠️ `organizacion_id` **y** `proyecto_id`, los dos no nulos, o la tabla no es
-- `TablaAcotable` (`lib/db/alcance.ts:316`, que exige `id`, `proyectoId` y
-- `organizacionId`) y **ninguna de las seis puertas la puede escribir** — el
-- compilador lo rechaza en la primera línea de la Server Action. Es literalmente
-- la lección que obligó a la 021, y se escribe bien de entrada en vez de
-- descubrirse contra el compilador.
create table canonico.contratos_obra (
  id                uuid primary key default gen_random_uuid(),
  organizacion_id   uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id       uuid not null references canonico.proyectos(id) on delete cascade,
  tercero_id        uuid not null references canonico.terceros(id) on delete restrict,
  partida_id        uuid not null references canonico.partidas(id) on delete restrict,
  codigo            text,                  -- el folio del cliente, si lo tiene
  descripcion       text,                  -- el alcance, en una línea
  monto_contratado  numeric(18,2) not null,
  anticipo_pct      numeric(5,2),
  retencion_pct     numeric(5,2),
  fecha_firma       date,
  fecha_inicio      date,
  fecha_fin_pactada date,
  estatus           canonico.estatus_contrato not null default 'vigente',
  nota              text,
  -- provenance (regla 3 del proyecto). `origen` nace 'manual' porque estos tres
  -- primeros contratos se capturan a mano; la lista se deja idéntica a la de
  -- `gastos` para que el día que entren por ingesta no haya que ampliarla.
  origen            text not null default 'manual'
                      check (origen in ('excel','pdf','manual','reconstruido','api')),
  documento_id      uuid references ingesta.documentos(id) on delete set null,
  fuente_ref        jsonb,
  business_key      text not null,
  -- bitemporal, para las órdenes de cambio. Ver la nota del encabezado.
  vigente_desde     date not null default current_date,
  vigente_hasta     date,
  conocido_desde    timestamptz not null default now(),
  conocido_hasta    timestamptz,
  reemplaza_a       uuid references canonico.contratos_obra(id),
  cerrado_por       uuid,
  creado_por        uuid references canonico.usuarios(id) on delete set null
);

-- El mismo único parcial de `gastos` y `presupuesto`. Ver el ⚠️ del encabezado
-- sobre `on conflict`.
create unique index contratos_obra_vigente_uk
  on canonico.contratos_obra (proyecto_id, business_key)
  where conocido_hasta is null and vigente_hasta is null;

create index on canonico.contratos_obra (proyecto_id, tercero_id);
create index on canonico.contratos_obra (partida_id);

comment on table canonico.contratos_obra is
  'Lo contratado con cada contratista. Bitemporal: una orden de cambio cierra la versión y abre otra, para que "¿contra qué monto medíamos en marzo?" tenga respuesta.';
comment on column canonico.contratos_obra.estatus is
  'Declarado, no derivado de fechas: un contrato vencido pero no finiquitado sigue vigente, y uno cancelado no revive porque su fecha de fin sea futura.';
comment on column canonico.contratos_obra.creado_por is
  'Quién lo capturó. Estos contratos se teclean a mano, así que sin autor son una afirmación sin firma — el mismo argumento de `unidades_venta.actualizado_por` en la 015.';

-- El único que sostiene la llave compuesta del paso 3. Ver ahí por qué.
alter table canonico.contratos_obra
  add constraint contratos_obra_id_proyecto_uk unique (id, proyecto_id);

comment on constraint contratos_obra_id_proyecto_uk on canonico.contratos_obra is
  'Existe solo para que gastos pueda apuntar a (id, proyecto_id) y no pueda ligarse a un contrato de otro proyecto.';

-- -----------------------------------------------------------------------------
-- 3. `gastos.contrato_id` — el vínculo pago ↔ contrato
-- -----------------------------------------------------------------------------
-- Nulable **a propósito**: la inmensa mayoría de los gastos no son de obra, y de
-- los que sí lo son, el vínculo se asigna después. **Un gasto sin contrato no es
-- un error, es lo normal** — 380 de los 455 lo van a estar para siempre.
--
-- El task 020 (Decisión 3) descartó derivar el vínculo por
-- (beneficiario, partida, rango de fechas): dos contratos solapados del mismo
-- contratista y la misma partida son indistinguibles, y ese error **no revienta,
-- reparte mal** el pagado entre dos contratos. Cuando no se sabe, se marca y se
-- le pregunta a un humano.
alter table canonico.gastos
  add column contrato_id uuid;

-- 🚨 LLAVE FORÁNEA COMPUESTA, y esto NO estaba en el task 020 — se agrega aquí
-- con el mismo argumento que cerró la 021.
--
-- Una FK simple `contrato_id -> contratos_obra(id)` deja pasar que un gasto del
-- proyecto A se ligue a un contrato del proyecto B. Eso **no revienta**: hace que
-- `v_contratos_obra` sume ese pago al `pagado` del contrato ajeno. O sea un
-- número financiero cruzando proyectos, en silencio, que es el único modo de
-- falla que importa en este producto.
--
-- Y no lo cubre la frontera de TypeScript: `asignarContratoAGastos()` va por
-- `actualizarEn()`, que acota **los gastos** por organización y proyecto — pero
-- nada mira a qué proyecto pertenece el `contrato_id` que se les escribe. La
-- puerta protege el lado que actualiza, no el valor que se guarda.
--
-- Se cierra declarativamente, igual que en `ingesta.renglones`: Postgres hace
-- imposible la discrepancia y no queda regla que recordar.
--
-- ⚠️ Con `contrato_id` nulo la restricción **no se evalúa** (MATCH SIMPLE es el
-- comportamiento por omisión: si alguna columna de la llave es NULL, la fila
-- pasa). Es justo lo que se quiere aquí — el gasto sin contrato es el caso
-- normal— y por eso la columna puede ser nulable sin aflojar nada.
alter table canonico.gastos
  add constraint gastos_contrato_proyecto_fk
  foreign key (contrato_id, proyecto_id)
  references canonico.contratos_obra (id, proyecto_id)
  on delete set null;

-- El índice del lado que referencia. Sin él, borrar un contrato obliga a un seq
-- scan de `gastos` por cada fila, y es además el índice que usa el `pagado` de
-- `v_contratos_obra`. Parcial porque la enorme mayoría de las filas son nulas y
-- un índice completo sería casi todo hojas vacías.
create index gastos_contrato_idx
  on canonico.gastos (contrato_id, proyecto_id)
  where contrato_id is not null;

comment on column canonico.gastos.contrato_id is
  'Contra qué contrato corre este pago. Nulo es lo normal: la mayoría de los gastos no son de obra. Explícito y no derivado de (beneficiario, partida, fechas), porque dos contratos solapados del mismo contratista son indistinguibles y el error repartiría mal en vez de reventar. La llave compuesta impide que apunte a un contrato de otro proyecto.';

-- -----------------------------------------------------------------------------
-- 4. RLS — porque la 018 sigue sin aplicarse
-- -----------------------------------------------------------------------------
-- La 018, que retira las 114 políticas, está escrita y probada pero **NO
-- aplicada**. Mientras eso siga así, `canonico` tiene `force row level security`
-- en sus 30 tablas y una tabla nueva sin política quedaría incoherente con todas
-- las demás — y además ilegible para `service_role`… no: ilegible para
-- `authenticated`, que es quien las políticas gobiernan.
--
-- El loop de la 008 que enciende RLS recorrió `pg_tables` **en su momento**, así
-- que una tabla creada después no queda cubierta: hay que encenderlo aquí.
--
-- Las políticas son literalmente las de la familia "datos sensibles a costos"
-- (008 §gastos/presupuesto/comisiones), ya partidas en insert/update/delete como
-- las dejó la 011. Se escriben explícitas en vez de en un loop: son cuatro y
-- leerlas vale más que ahorrarlas.
alter table canonico.contratos_obra enable row level security;
alter table canonico.contratos_obra force  row level security;

create policy contratos_obra_lectura on canonico.contratos_obra
  for select using (
    proyecto_id in (select canonico.proyectos_visibles())
    and canonico.puede_ver_costos(proyecto_id)
  );

create policy contratos_obra_insercion on canonico.contratos_obra
  for insert with check (
    proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );

create policy contratos_obra_actualizacion on canonico.contratos_obra
  for update using (
    proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  ) with check (
    proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );

create policy contratos_obra_borrado on canonico.contratos_obra
  for delete using (
    proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );

-- -----------------------------------------------------------------------------
-- 5. `lectura.v_proveedores` — a quién se le ha pagado
-- -----------------------------------------------------------------------------
-- Agrega **todos** los gastos, no solo los de la partida Obra: el catálogo es
-- general y la pantalla de Obra lo consume filtrado. Una vista, dos entradas
-- posibles — así un proveedor de Gastos Legales no obliga a una segunda vista
-- que diga casi lo mismo, que es el bug recurrente de este proyecto.
--
-- ⚠️ Expone `proyecto_id` y no `organizacion_id`, como las otras 15 vistas de
-- `lectura`. No es descuido: `VistaAcotable` (`alcance.ts:134`) acota por
-- `proyectoId`, y una vista sin esa columna **no compila** al pasarla por
-- `seleccionarDe()`.
--
-- 🚨 El filtro bitemporal no es opcional. Sin
-- `conocido_hasta is null and vigente_hasta is null`, el día que el task 010
-- promueva la primera corrección de un gasto, el pagado del contratista cuenta
-- las dos versiones — **y no revienta**, da una cifra mayor.
--
-- -----------------------------------------------------------------------------
-- Por qué el `left join` y por qué la fila sin beneficiario SE QUEDA
-- -----------------------------------------------------------------------------
-- 22 gastos por $23,804,956.49 —el 9.4% del total— no tienen `beneficiario_id`.
-- Un `join` interno los desaparecería: no daría null, daría **una suma menor**,
-- y el catálogo cerraría en $230.3M pareciendo completo. Con `left join` la
-- agrupación produce un renglón con `tercero_id` nulo que es el bucket de "sin
-- beneficiario", y **la suma de la vista reproduce el total de egresos al
-- centavo**. Medido contra producción el 13-ago-2026: 108 renglones = 107
-- proveedores + 1 bucket, y $254,076,484.16 exactos.
--
-- Quien pinte la tabla filtra `tercero_id is not null`; quien pinte el pie de
-- reconciliación no filtra nada. La decisión de mostrarlo es de la pantalla; la
-- de conservarlo, de la vista.
--
-- -----------------------------------------------------------------------------
-- Las tres columnas de ventana, y por qué van aquí y no en el componente
-- -----------------------------------------------------------------------------
-- **Regla 2 del proyecto: ninguna métrica se computa en la aplicación.** El pie
-- de reconciliación necesita tres cifras —atribuido, sin beneficiario, total— y
-- la forma cómoda de conseguirlas sería sumar los 108 renglones en TypeScript, o
-- traer dos agregados en dos consultas y restar. Las dos están prohibidas, y la
-- segunda además da dos instantes distintos para un mismo renglón.
--
-- Van como funciones de ventana sobre `proyecto_id`, así que **cada renglón trae
-- la reconciliación completa** y el pie no calcula nada: lee. Es el mismo patrón
-- que `pct_del_total` en `v_egresos_por_partida` (016).
create view lectura.v_proveedores
with (security_invoker = true) as
select
  g.proyecto_id,
  g.beneficiario_id                                as tercero_id,
  t.nombre                                         as beneficiario,
  t.rfc,
  t.es_socio,
  count(*)                                         as movimientos,
  sum(g.monto)                                     as pagado,
  min(g.fecha)                                     as primer_pago,
  max(g.fecha)                                     as ultimo_pago,
  count(distinct g.partida_id)                     as partidas,
  round(
    100.0 * sum(g.monto)
    / nullif(sum(sum(g.monto)) over (partition by g.proyecto_id), 0),
    2
  )                                                as pct_del_total,
  -- La reconciliación, completa en cada renglón. Ver la nota de arriba.
  --
  -- 🚨 Los dos `filter` van con `coalesce(..., 0)` y **eso lo encontró correrlo,
  -- no leerlo**: medido el 13-ago-2026 en la base desechable, un proyecto cuyos
  -- gastos TODOS tienen beneficiario da `sin_beneficiario_proyecto` = NULL, no 0
  -- —`sum()` sobre cero filas es NULL—, y entonces el pie de reconciliación no
  -- puede sumar sus tres cifras.
  --
  -- Es la misma excepción deliberada que `v_contratos_obra.pagado`, con el mismo
  -- argumento: dentro de un renglón de esta vista **el proyecto tiene gastos por
  -- construcción** (si no tuviera, el `group by` no habría producido la fila), así
  -- que «cero pesos sin beneficiario» es una **afirmación verificada** sobre un
  -- proyecto totalmente atribuido, no un dato ausente. `egresos_proyecto` no lo
  -- lleva porque ahí NULL sería imposible por la misma razón.
  sum(sum(g.monto)) over (partition by g.proyecto_id)
                                                   as egresos_proyecto,
  coalesce(
    sum(sum(g.monto)) filter (where g.beneficiario_id is not null)
      over (partition by g.proyecto_id), 0)        as atribuido_proyecto,
  coalesce(
    sum(sum(g.monto)) filter (where g.beneficiario_id is null)
      over (partition by g.proyecto_id), 0)        as sin_beneficiario_proyecto
from canonico.gastos g
left join canonico.terceros t on t.id = g.beneficiario_id
where g.conocido_hasta is null and g.vigente_hasta is null
group by g.proyecto_id, g.beneficiario_id, t.nombre, t.rfc, t.es_socio;

comment on view lectura.v_proveedores is
  'Lo pagado por proveedor, agregado. Incluye un renglón con tercero_id nulo que agrupa los 22 gastos sin beneficiario: sin él la vista sumaría $230.3M pareciendo completa en vez de los $254.1M reales. Las tres columnas _proyecto traen la reconciliación entera en cada fila para que el pie no calcule nada (regla 2).';

comment on column lectura.v_proveedores.es_socio is
  'Se expone porque los contratistas que además son socios son justo donde viven los terceros duplicados que descuadran lectura.v_capital. La pantalla los tiene que poder señalar.';

-- -----------------------------------------------------------------------------
-- 6. `lectura.v_contratos_obra` — contratado contra pagado
-- -----------------------------------------------------------------------------
-- 🚨 **`pagado` es 0 y no NULL cuando el contrato no tiene pagos asignados.** Es
-- una excepción deliberada a la regla que sigue el resto de la capa de lectura
-- («`sum()` sobre cero filas es NULL y esa distinción se conserva»), y tiene
-- motivo: un contrato firmado sin un solo pago **no es una ausencia de dato, es
-- una afirmación** — se contrataron $77M y no se ha ejercido nada. Mostrar «—»
-- ahí escondería el caso más importante de la pantalla, que es el contrato que
-- no ha arrancado.
--
-- `saldo` y `pct_ejercido` se computan aquí y no en el componente, regla 2. El
-- `nullif` del divisor no es adorno: un contrato de monto cero daría división
-- entre cero, y lo que corresponde es null.
--
-- El `left join lateral` en vez de un `group by` sobre el join: agrupar obligaría
-- a meter las quince columnas del contrato en el `group by` y produciría
-- `contratado` duplicado por cada pago si algún día se agrega otra dimensión. La
-- lateral mantiene la vista en «un renglón por contrato» por construcción.
create view lectura.v_contratos_obra
with (security_invoker = true) as
select
  c.id                          as contrato_id,
  c.proyecto_id,
  c.tercero_id,
  t.nombre                      as contratista,
  c.partida_id,
  p.nombre                      as partida,
  c.codigo,
  c.descripcion,
  c.monto_contratado            as contratado,
  c.anticipo_pct,
  c.retencion_pct,
  c.fecha_firma,
  c.fecha_inicio,
  c.fecha_fin_pactada,
  c.estatus,
  coalesce(pagos.pagado, 0)     as pagado,
  coalesce(pagos.movimientos, 0) as movimientos,
  c.monto_contratado - coalesce(pagos.pagado, 0) as saldo,
  round(
    100.0 * coalesce(pagos.pagado, 0) / nullif(c.monto_contratado, 0),
    2
  )                             as pct_ejercido,
  c.nota
from canonico.contratos_obra c
join canonico.terceros t  on t.id = c.tercero_id
join canonico.partidas p  on p.id = c.partida_id
left join lateral (
  select
    sum(g.monto) as pagado,
    count(*)     as movimientos
  from canonico.gastos g
  where g.contrato_id = c.id
    -- El mismo filtro bitemporal, por la misma razón: sin él una corrección
    -- promovida por el 010 contaría el pago dos veces contra el contrato.
    and g.conocido_hasta is null
    and g.vigente_hasta  is null
) pagos on true
where c.conocido_hasta is null
  and c.vigente_hasta  is null;

comment on view lectura.v_contratos_obra is
  'Contratado contra pagado, por contrato. `pagado` es 0 y no NULL a propósito: un contrato sin pagos es una afirmación, no una ausencia. No se agrega junto a v_real_vs_presupuesto sin decir cuál contiene a cuál — el contrato es un subconjunto de la partida, no un sumando.';

-- -----------------------------------------------------------------------------
-- 7. Privilegios
-- -----------------------------------------------------------------------------
-- Las vistas son nuevas, así que `alter default privileges` de la 010 ya les
-- otorga `select` a `authenticated` y `service_role`. Se repiten porque son
-- baratos y porque el síntoma de que falten es una vista que se comporta como
-- inexistente, no un error legible.
--
-- ⚠️ La 017 le quitó `usage` sobre el esquema a `authenticated`, así que el grant
-- no le sirve de nada hoy. No es contradicción: se conserva la simetría con las
-- otras 15 vistas para que el día que alguien devuelva el `usage` no queden dos
-- vistas comportándose distinto que nadie recuerde por qué.
grant select on lectura.v_proveedores    to authenticated;
grant select on lectura.v_contratos_obra to authenticated;
grant select on lectura.v_proveedores    to service_role;
grant select on lectura.v_contratos_obra to service_role;

-- La tabla nueva, con los mismos privilegios que el resto de `canonico`.
grant select, insert, update, delete on canonico.contratos_obra to authenticated;
grant all                            on canonico.contratos_obra to service_role;

commit;
