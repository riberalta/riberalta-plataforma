-- =============================================================================
-- 027 · Proforma paramétrico: la foto inicial del proyecto, congelada
-- =============================================================================
-- Sale del task 023. Una tabla, sin vistas nuevas todavía — la comparación
-- contra `v_pyl` es la Fase B de ese task, no esta migración.
--
-- -----------------------------------------------------------------------------
-- Qué es, y qué NO es
-- -----------------------------------------------------------------------------
-- Es un **insumo**, no una métrica derivada — la regla 2 del proyecto
-- ("ninguna métrica se almacena") es sobre cifras que el sistema calcula desde
-- hechos de `canonico`; esto es lo contrario, una cifra que alguien capturó
-- fuera del sistema y que el sistema solo guarda. Mismo trato que ya recibe
-- `canonico.presupuesto`.
--
-- No es una tabla bitemporal como `gastos`/`presupuesto`/`contratos_obra`: es
-- una foto, se escribe una vez y no se edita. La pregunta de si algún día se
-- versiona (un proyecto que re-firma su proforma a medio camino) queda abierta
-- a propósito — task 023 §5 — y por eso el único es sobre `proyecto_id` solo,
-- no sobre `(proyecto_id, vigente_desde)` como los bitemporales. Si el día que
-- haga falta versionar llega, esta migración se reemplaza por una que sí lo
-- sea; no se adivina hoy una forma que puede no ser la correcta.
--
-- -----------------------------------------------------------------------------
-- 🚨 Los valores NO son el crudo del archivo fuente — decisión de Alex, 2-sep-2026
-- -----------------------------------------------------------------------------
-- `costo_directo_obra` (y lo que de ahí se repropaga: `utilidad_neta`,
-- `margen_pct`) usa $22,000/m² — el punto medio del rango que Alex recordó de
-- la junta del 27-ago-2026 con Manuel ($21,000-$23,000/m²) — en vez del
-- $18,694.50-$18,907.17/m² que trae `Modelo Financiero Riberalta.xlsx`. Como
-- San Jerónimo es dato sintético y no un cliente real, se decidió no preservar
-- el crudo del archivo como registro de auditoría (regla 3 del proyecto es
-- sobre hechos de clientes reales). `nota_metodologia` documenta el ajuste en
-- cada fila para quien la consulte sin haber leído el task. Detalle completo
-- —incluida la fórmula real de `Summary!C15`/`C18` contra la que se trazó
-- esto— en `Desarrollo/ai_docs/tasks/023_proforma_parametrico.md` §1.3.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. `canonico.proforma_parametrico`
-- -----------------------------------------------------------------------------
-- `organizacion_id` y `proyecto_id`, los dos `not null`: es la condición de
-- `TablaAcotable` (`lib/db/alcance.ts`) para que `seleccionarEn()`/
-- `insertarEn()` la puedan escribir sin sumar una séptima puerta.
create table canonico.proforma_parametrico (
  id                  uuid primary key default gen_random_uuid(),
  organizacion_id     uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id         uuid not null references canonico.proyectos(id) on delete cascade,
  -- De qué archivo salió la plantilla. Nulable y `on delete set null`: el
  -- documento es contexto, no la fuente de verdad de los valores (que ya no
  -- son el crudo de esa hoja, ver el aviso de arriba) — perder el documento no
  -- debe poder llevarse la foto entre las patas.
  documento_id        uuid references ingesta.documentos(id) on delete set null,

  ingresos_totales    numeric(18,2) not null,
  comisiones_venta    numeric(18,2) not null,
  costo_terreno       numeric(18,2) not null,
  costo_directo_obra  numeric(18,2) not null,
  costos_indirectos   numeric(18,2) not null,
  costos_financieros  numeric(18,2) not null,
  utilidad_neta       numeric(18,2) not null,
  margen_pct          numeric(7,4) not null,

  costo_obra_m2       numeric(12,2),
  precio_m2_promedio  numeric(12,2),

  -- Del archivo original, SIN ajustar (dependen de la curva de dispersión
  -- mensual de `Inputs Proforma`, que esta migración no reimplementa — ver el
  -- aviso de arriba). La pantalla los marca "del modelo original".
  tir_proyecto        numeric(7,4),
  tir_objetivo        numeric(7,4),
  moic                numeric(7,4),

  -- Conceptos del Development Budget, en jsonb y no en columnas fijas: no hay
  -- garantía de que el siguiente proyecto traiga el mismo desglose que San
  -- Jerónimo, y once columnas serían asumir que sí.
  development_budget  jsonb not null default '{}'::jsonb,

  -- Qué se ajustó y por qué, en texto — para quien encuentre esta fila sin
  -- haber leído el task 023.
  nota_metodologia    text,

  creado_en           timestamptz not null default now(),
  creado_por          uuid references canonico.usuarios(id) on delete set null,

  -- Una foto por proyecto, para el MVP. Ver la nota de arriba sobre
  -- versionado: si el día de mañana hace falta una segunda foto por el mismo
  -- proyecto, este único se reemplaza por uno compuesto, no se rodea con un
  -- índice parcial que nadie pidió todavía.
  constraint proforma_parametrico_proyecto_uk unique (proyecto_id)
);

comment on table canonico.proforma_parametrico is
  'La foto inicial firmada de un proyecto — snapshot inmutable, un insumo externo y no una métrica calculada. Task 023. costo_directo_obra/utilidad_neta/margen_pct pueden diferir del archivo fuente a propósito: ver nota_metodologia de cada fila y el task doc.';

-- -----------------------------------------------------------------------------
-- 2. RLS — porque la 018 sigue sin aplicarse
-- -----------------------------------------------------------------------------
-- Mismo trato que `contratos_obra` (024 §4): mientras la 018 no se aplique,
-- `canonico` tiene `force row level security` en sus tablas y una tabla nueva
-- sin política queda incoherente con las demás. Es dato financiero —el mismo
-- criterio que ya usan gastos/presupuesto/comisiones—, así que la lectura pasa
-- por `puede_ver_costos()`.
alter table canonico.proforma_parametrico enable row level security;
alter table canonico.proforma_parametrico force  row level security;

create policy proforma_parametrico_lectura on canonico.proforma_parametrico
  for select using (
    proyecto_id in (select canonico.proyectos_visibles())
    and canonico.puede_ver_costos(proyecto_id)
  );

create policy proforma_parametrico_insercion on canonico.proforma_parametrico
  for insert with check (
    proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );

create policy proforma_parametrico_actualizacion on canonico.proforma_parametrico
  for update using (
    proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  ) with check (
    proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );

create policy proforma_parametrico_borrado on canonico.proforma_parametrico
  for delete using (
    proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );

-- -----------------------------------------------------------------------------
-- 3. Grants — igual que el resto de `canonico`
-- -----------------------------------------------------------------------------
grant select, insert, update, delete on canonico.proforma_parametrico to authenticated;
grant all                            on canonico.proforma_parametrico to service_role;

commit;
