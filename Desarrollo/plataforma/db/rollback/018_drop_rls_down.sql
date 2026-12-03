-- =============================================================================
-- Rollback de 018 · Devuelve RLS a como estaba antes del task 019
-- =============================================================================
-- 🚨 **ARCHIVO GENERADO.** Lo produce `rollback/generar_018_down.sh` leyendo
-- `pg_policies` de una base que todavía tenía las políticas puestas. No lo
-- edites a mano: si hace falta cambiarlo, se regenera.
--
-- Es un **espejo exacto** de lo que existía, no una copia de `008_rls.sql` y de
-- la `011`. La diferencia importa: una copia se queda vieja en cuanto alguien
-- toca una política en una migración nueva —como ya pasó con la `011` y con la
-- `016`— y entonces restituye un estado que no es el que había. Esa es la peor
-- clase de rollback: el que parece que funcionó.
--
-- -----------------------------------------------------------------------------
-- ⚠️ Necesario pero NO suficiente
-- -----------------------------------------------------------------------------
-- Volver a poner las políticas **no devuelve la aplicación a usar RLS**. Desde
-- el task 019 la app conecta con el rol `postgres`, que tiene `rolbypassrls`, y
-- estas políticas no la tocan. Correr esto sirve para:
--
--   · volver a exponer los datos por PostgREST (junto con revertir la 017), o
--   · restituir la defensa en profundidad si algún día se decide que la
--     frontera de TypeScript no basta.
--
-- Para lo primero hace falta ADEMÁS revertir la 017 y volver el código a antes
-- de la Fase 3 del task 019.
--
-- No pierde datos: son políticas, no filas.
-- =============================================================================

-- Generado el 2026-08-13 desde una base con 118 políticas.

-- -----------------------------------------------------------------------------
-- 1. Volver a activar RLS en las tablas que lo tenían
-- -----------------------------------------------------------------------------
alter table canonico.avance_obra enable row level security;
alter table canonico.avance_obra force row level security;
alter table canonico.comisiones enable row level security;
alter table canonico.comisiones force row level security;
alter table canonico.contratos_obra enable row level security;
alter table canonico.contratos_obra force row level security;
alter table canonico.cuenta_alias enable row level security;
alter table canonico.cuenta_alias force row level security;
alter table canonico.cuentas enable row level security;
alter table canonico.cuentas force row level security;
alter table canonico.gastos enable row level security;
alter table canonico.gastos force row level security;
alter table canonico.inversionistas enable row level security;
alter table canonico.inversionistas force row level security;
alter table canonico.licencias enable row level security;
alter table canonico.licencias force row level security;
alter table canonico.movimientos_capital enable row level security;
alter table canonico.movimientos_capital force row level security;
alter table canonico.organizaciones enable row level security;
alter table canonico.organizaciones force row level security;
alter table canonico.pagos_recibidos enable row level security;
alter table canonico.pagos_recibidos force row level security;
alter table canonico.partidas enable row level security;
alter table canonico.partidas force row level security;
alter table canonico.plan_pagos enable row level security;
alter table canonico.plan_pagos force row level security;
alter table canonico.prestamo_movimientos enable row level security;
alter table canonico.prestamo_movimientos force row level security;
alter table canonico.prestamos enable row level security;
alter table canonico.prestamos force row level security;
alter table canonico.presupuesto enable row level security;
alter table canonico.presupuesto force row level security;
alter table canonico.proyecto_acceso enable row level security;
alter table canonico.proyecto_acceso force row level security;
alter table canonico.proyectos enable row level security;
alter table canonico.proyectos force row level security;
alter table canonico.supuestos_proyecto enable row level security;
alter table canonico.supuestos_proyecto force row level security;
alter table canonico.terceros enable row level security;
alter table canonico.terceros force row level security;
alter table canonico.traspasos_internos enable row level security;
alter table canonico.traspasos_internos force row level security;
alter table canonico.unidad_venta_componente enable row level security;
alter table canonico.unidad_venta_componente force row level security;
alter table canonico.unidades enable row level security;
alter table canonico.unidades force row level security;
alter table canonico.unidades_venta enable row level security;
alter table canonico.unidades_venta force row level security;
alter table canonico.usuarios enable row level security;
alter table canonico.usuarios force row level security;
alter table ingesta.corridas enable row level security;
alter table ingesta.corridas force row level security;
alter table ingesta.documentos enable row level security;
alter table ingesta.documentos force row level security;
alter table ingesta.perfiles_mapeo enable row level security;
alter table ingesta.perfiles_mapeo force row level security;
alter table ingesta.reglas_ruteo enable row level security;
alter table ingesta.reglas_ruteo force row level security;
alter table ingesta.renglones enable row level security;
alter table ingesta.renglones force row level security;

-- -----------------------------------------------------------------------------
-- 2. Las políticas, tal como estaban
-- -----------------------------------------------------------------------------
create policy avance_obra_actualizacion on canonico.avance_obra as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy avance_obra_borrado on canonico.avance_obra as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy avance_obra_insercion on canonico.avance_obra as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy avance_obra_lectura on canonico.avance_obra as permissive for select to public
  using ((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)));
create policy comisiones_actualizacion on canonico.comisiones as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy comisiones_borrado on canonico.comisiones as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy comisiones_insercion on canonico.comisiones as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy comisiones_lectura on canonico.comisiones as permissive for select to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id)));
create policy contratos_obra_actualizacion on canonico.contratos_obra as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy contratos_obra_borrado on canonico.contratos_obra as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy contratos_obra_insercion on canonico.contratos_obra as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy contratos_obra_lectura on canonico.contratos_obra as permissive for select to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id)));
create policy cuenta_alias_actualizacion on canonico.cuenta_alias as permissive for update to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy cuenta_alias_borrado on canonico.cuenta_alias as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy cuenta_alias_insercion on canonico.cuenta_alias as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy cuenta_alias_lectura on canonico.cuenta_alias as permissive for select to public
  using ((organizacion_id = canonico.org_actual()));
create policy cuentas_actualizacion on canonico.cuentas as permissive for update to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy cuentas_borrado on canonico.cuentas as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy cuentas_insercion on canonico.cuentas as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy cuentas_lectura on canonico.cuentas as permissive for select to public
  using ((organizacion_id = canonico.org_actual()));
create policy gastos_actualizacion on canonico.gastos as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy gastos_borrado on canonico.gastos as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy gastos_insercion on canonico.gastos as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy gastos_lectura on canonico.gastos as permissive for select to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id)));
create policy inversionistas_actualizacion on canonico.inversionistas as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy inversionistas_borrado on canonico.inversionistas as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy inversionistas_insercion on canonico.inversionistas as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy inversionistas_lectura on canonico.inversionistas as permissive for select to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id)));
create policy licencias_actualizacion on canonico.licencias as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy licencias_borrado on canonico.licencias as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy licencias_insercion on canonico.licencias as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy licencias_lectura on canonico.licencias as permissive for select to public
  using ((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)));
create policy movimientos_capital_actualizacion on canonico.movimientos_capital as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy movimientos_capital_borrado on canonico.movimientos_capital as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy movimientos_capital_insercion on canonico.movimientos_capital as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy movimientos_capital_lectura on canonico.movimientos_capital as permissive for select to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id)));
create policy org_admin on canonico.organizaciones as permissive for update to public
  using (((id = canonico.org_actual()) AND (canonico.rol_actual() = 'owner'::canonico.rol_organizacion)));
create policy org_propia on canonico.organizaciones as permissive for select to public
  using ((id = canonico.org_actual()));
create policy pagos_recibidos_actualizacion on canonico.pagos_recibidos as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy pagos_recibidos_borrado on canonico.pagos_recibidos as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy pagos_recibidos_insercion on canonico.pagos_recibidos as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy pagos_recibidos_lectura on canonico.pagos_recibidos as permissive for select to public
  using ((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)));
create policy partidas_actualizacion on canonico.partidas as permissive for update to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy partidas_borrado on canonico.partidas as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy partidas_insercion on canonico.partidas as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy partidas_lectura on canonico.partidas as permissive for select to public
  using ((organizacion_id = canonico.org_actual()));
create policy plan_pagos_actualizacion on canonico.plan_pagos as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy plan_pagos_borrado on canonico.plan_pagos as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy plan_pagos_insercion on canonico.plan_pagos as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy plan_pagos_lectura on canonico.plan_pagos as permissive for select to public
  using ((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)));
create policy prestamo_movimientos_actualizacion on canonico.prestamo_movimientos as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy prestamo_movimientos_borrado on canonico.prestamo_movimientos as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy prestamo_movimientos_insercion on canonico.prestamo_movimientos as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy prestamo_movimientos_lectura on canonico.prestamo_movimientos as permissive for select to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id)));
create policy prestamos_actualizacion on canonico.prestamos as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy prestamos_borrado on canonico.prestamos as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy prestamos_insercion on canonico.prestamos as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy prestamos_lectura on canonico.prestamos as permissive for select to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id)));
create policy presupuesto_actualizacion on canonico.presupuesto as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy presupuesto_borrado on canonico.presupuesto as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy presupuesto_insercion on canonico.presupuesto as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy presupuesto_lectura on canonico.presupuesto as permissive for select to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id)));
create policy acceso_actualizacion on canonico.proyecto_acceso as permissive for update to public
  using (((canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion])) AND (EXISTS ( SELECT 1
   FROM canonico.usuarios u
  WHERE ((u.id = proyecto_acceso.usuario_id) AND (u.organizacion_id = canonico.org_actual())))) AND (EXISTS ( SELECT 1
   FROM canonico.proyectos p
  WHERE ((p.id = proyecto_acceso.proyecto_id) AND (p.organizacion_id = canonico.org_actual()))))))
  with check (((canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion])) AND (EXISTS ( SELECT 1
   FROM canonico.usuarios u
  WHERE ((u.id = proyecto_acceso.usuario_id) AND (u.organizacion_id = canonico.org_actual())))) AND (EXISTS ( SELECT 1
   FROM canonico.proyectos p
  WHERE ((p.id = proyecto_acceso.proyecto_id) AND (p.organizacion_id = canonico.org_actual()))))));
create policy acceso_borrado on canonico.proyecto_acceso as permissive for delete to public
  using (((canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion])) AND (EXISTS ( SELECT 1
   FROM canonico.usuarios u
  WHERE ((u.id = proyecto_acceso.usuario_id) AND (u.organizacion_id = canonico.org_actual())))) AND (EXISTS ( SELECT 1
   FROM canonico.proyectos p
  WHERE ((p.id = proyecto_acceso.proyecto_id) AND (p.organizacion_id = canonico.org_actual()))))));
create policy acceso_insercion on canonico.proyecto_acceso as permissive for insert to public
  with check (((canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion])) AND (EXISTS ( SELECT 1
   FROM canonico.usuarios u
  WHERE ((u.id = proyecto_acceso.usuario_id) AND (u.organizacion_id = canonico.org_actual())))) AND (EXISTS ( SELECT 1
   FROM canonico.proyectos p
  WHERE ((p.id = proyecto_acceso.proyecto_id) AND (p.organizacion_id = canonico.org_actual()))))));
create policy acceso_visible on canonico.proyecto_acceso as permissive for select to public
  using (((usuario_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM canonico.usuarios u
  WHERE ((u.id = proyecto_acceso.usuario_id) AND (u.organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion])))))));
create policy proyectos_actualizacion on canonico.proyectos as permissive for update to public
  using (((id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy proyectos_borrado on canonico.proyectos as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion]))));
create policy proyectos_insercion on canonico.proyectos as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion]))));
create policy proyectos_lectura on canonico.proyectos as permissive for select to public
  using ((id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)));
create policy supuestos_proyecto_actualizacion on canonico.supuestos_proyecto as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy supuestos_proyecto_borrado on canonico.supuestos_proyecto as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy supuestos_proyecto_insercion on canonico.supuestos_proyecto as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy supuestos_proyecto_lectura on canonico.supuestos_proyecto as permissive for select to public
  using ((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)));
create policy terceros_actualizacion on canonico.terceros as permissive for update to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy terceros_borrado on canonico.terceros as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy terceros_insercion on canonico.terceros as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy terceros_lectura on canonico.terceros as permissive for select to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.es_personal_interno() OR (EXISTS ( SELECT 1
   FROM canonico.unidades_venta uv
  WHERE ((uv.cliente_id = terceros.id) AND (uv.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))) OR (EXISTS ( SELECT 1
   FROM canonico.inversionistas i
  WHERE ((i.tercero_id = terceros.id) AND (i.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))) OR (EXISTS ( SELECT 1
   FROM canonico.gastos g
  WHERE ((g.beneficiario_id = terceros.id) AND (g.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))))));
create policy traspasos_internos_actualizacion on canonico.traspasos_internos as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy traspasos_internos_borrado on canonico.traspasos_internos as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy traspasos_internos_insercion on canonico.traspasos_internos as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy traspasos_internos_lectura on canonico.traspasos_internos as permissive for select to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id)));
create policy componente_actualizacion on canonico.unidad_venta_componente as permissive for update to public
  using (((canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion])) AND (unidad_venta_id IN ( SELECT unidades_venta.id
   FROM canonico.unidades_venta
  WHERE (unidades_venta.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))))
  with check (((canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion])) AND (unidad_venta_id IN ( SELECT unidades_venta.id
   FROM canonico.unidades_venta
  WHERE (unidades_venta.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))));
create policy componente_borrado on canonico.unidad_venta_componente as permissive for delete to public
  using (((canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion])) AND (unidad_venta_id IN ( SELECT unidades_venta.id
   FROM canonico.unidades_venta
  WHERE (unidades_venta.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))));
create policy componente_insercion on canonico.unidad_venta_componente as permissive for insert to public
  with check (((canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion])) AND (unidad_venta_id IN ( SELECT unidades_venta.id
   FROM canonico.unidades_venta
  WHERE (unidades_venta.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))));
create policy componente_lectura on canonico.unidad_venta_componente as permissive for select to public
  using ((unidad_venta_id IN ( SELECT unidades_venta.id
   FROM canonico.unidades_venta
  WHERE (unidades_venta.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)))));
create policy unidades_actualizacion on canonico.unidades as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy unidades_borrado on canonico.unidades as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy unidades_insercion on canonico.unidades as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy unidades_lectura on canonico.unidades as permissive for select to public
  using ((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)));
create policy unidades_venta_actualizacion on canonico.unidades_venta as permissive for update to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy unidades_venta_borrado on canonico.unidades_venta as permissive for delete to public
  using (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy unidades_venta_insercion on canonico.unidades_venta as permissive for insert to public
  with check (((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy unidades_venta_lectura on canonico.unidades_venta as permissive for select to public
  using ((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)));
create policy usuarios_actualizacion on canonico.usuarios as permissive for update to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion]))))
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion])) AND ((rol <> 'owner'::canonico.rol_organizacion) OR (canonico.rol_actual() = 'owner'::canonico.rol_organizacion))));
create policy usuarios_borrado on canonico.usuarios as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion]))));
create policy usuarios_insercion on canonico.usuarios as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion])) AND ((rol <> 'owner'::canonico.rol_organizacion) OR (canonico.rol_actual() = 'owner'::canonico.rol_organizacion))));
create policy usuarios_mismo_tenant on canonico.usuarios as permissive for select to public
  using ((organizacion_id = canonico.org_actual()));
create policy corridas_actualizacion on ingesta.corridas as permissive for update to public
  using (((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy corridas_borrado on ingesta.corridas as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy corridas_insercion on ingesta.corridas as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy corridas_lectura on ingesta.corridas as permissive for select to public
  using (((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))));
create policy documentos_actualizacion on ingesta.documentos as permissive for update to public
  using (((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy documentos_borrado on ingesta.documentos as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy documentos_insercion on ingesta.documentos as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy documentos_lectura on ingesta.documentos as permissive for select to public
  using (((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))));
create policy perfiles_mapeo_actualizacion on ingesta.perfiles_mapeo as permissive for update to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy perfiles_mapeo_borrado on ingesta.perfiles_mapeo as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy perfiles_mapeo_insercion on ingesta.perfiles_mapeo as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy perfiles_mapeo_lectura on ingesta.perfiles_mapeo as permissive for select to public
  using ((organizacion_id = canonico.org_actual()));
create policy reglas_ruteo_actualizacion on ingesta.reglas_ruteo as permissive for update to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))))
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy reglas_ruteo_borrado on ingesta.reglas_ruteo as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy reglas_ruteo_insercion on ingesta.reglas_ruteo as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion]))));
create policy reglas_ruteo_lectura on ingesta.reglas_ruteo as permissive for select to public
  using ((organizacion_id = canonico.org_actual()));
create policy renglones_actualizacion on ingesta.renglones as permissive for update to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion])) AND (corrida_id IN ( SELECT c.id
   FROM ingesta.corridas c
  WHERE (c.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))))
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion])) AND (corrida_id IN ( SELECT c.id
   FROM ingesta.corridas c
  WHERE (c.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))));
create policy renglones_borrado on ingesta.renglones as permissive for delete to public
  using (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion])) AND (corrida_id IN ( SELECT c.id
   FROM ingesta.corridas c
  WHERE (c.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))));
create policy renglones_insercion on ingesta.renglones as permissive for insert to public
  with check (((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion])) AND (corrida_id IN ( SELECT c.id
   FROM ingesta.corridas c
  WHERE (c.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))));
create policy renglones_lectura on ingesta.renglones as permissive for select to public
  using (((organizacion_id = canonico.org_actual()) AND (corrida_id IN ( SELECT c.id
   FROM ingesta.corridas c
  WHERE (c.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))));
