-- =============================================================================
-- Montaje de aislamiento — dos organizaciones, cinco usuarios, tres proyectos
-- =============================================================================
-- El fixture que `npm run pruebas:alcance` necesita para medir que ningún
-- renglón cruza entre inquilinos.
--
-- -----------------------------------------------------------------------------
-- De dónde sale y por qué se conserva
-- -----------------------------------------------------------------------------
-- Es el montaje de `prueba_rls.sql`, que se retiró en la Fase 5 del task 019.
-- Aquel archivo verificaba las 114 políticas de RLS con `set role authenticated`;
-- la migración 017 le quitó los privilegios a ese rol y la 018 borró las
-- políticas, así que sus aserciones dejaron de medir nada.
--
-- **El montaje sí sigue valiendo**, y por eso vive aquí en vez de haberse
-- perdido con el resto: define exactamente el escenario que hace falta para
-- probar aislamiento —un supervisor que alcanza todo, una contadora acotada a
-- un proyecto, y un vecino que no debe ver nada— y ese escenario no cambió
-- porque cambiara quién lo hace cumplir.
--
-- Quien mide ahora es `lib/pruebas-alcance.ts`, que además le agrega un
-- proyecto a la organización vecina para que su alcance no venga vacío.
--
-- 🛑 **Nunca contra producción.** Da de alta usuarios en `auth.users`, una
-- segunda organización y un comprador ficticio con PII.
-- =============================================================================

\set ON_ERROR_STOP on

-- ---- MONTAJE: cualquier fallo aquí invalida todo lo que sigue ----
\set ON_ERROR_STOP on

-- -----------------------------------------------------------------------------
-- Montaje: dos tenants, dos proyectos en el nuestro, cuatro usuarios
-- -----------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111','supervisor@riberalta.mx'),
  ('22222222-2222-2222-2222-222222222222','contadora@riberalta.mx'),
  ('33333333-3333-3333-3333-333333333333','admin@riberalta.mx'),
  ('44444444-4444-4444-4444-444444444444','ajeno@otradesarrolladora.mx')
on conflict do nothing;

-- El vecino que nunca debe ver nada de aquí.
insert into canonico.organizaciones (id, nombre, slug)
values ('99999999-9999-9999-9999-999999999999', 'Otra Desarrolladora', 'otra')
on conflict do nothing;

insert into canonico.usuarios (id, organizacion_id, nombre, email, rol)
select '11111111-1111-1111-1111-111111111111', id, 'Supervisor', 'supervisor@riberalta.mx', 'admin'
from canonico.organizaciones where slug = 'riberalta' on conflict do nothing;

-- La contadora: rol de organización `editor`, acotada por proyecto_acceso.
insert into canonico.usuarios (id, organizacion_id, nombre, email, rol)
select '22222222-2222-2222-2222-222222222222', id, 'Contadora', 'contadora@riberalta.mx', 'editor'
from canonico.organizaciones where slug = 'riberalta' on conflict do nothing;

insert into canonico.usuarios (id, organizacion_id, nombre, email, rol)
select '33333333-3333-3333-3333-333333333333', id, 'Admin', 'admin@riberalta.mx', 'admin'
from canonico.organizaciones where slug = 'riberalta' on conflict do nothing;

insert into canonico.usuarios (id, organizacion_id, nombre, email, rol)
values ('44444444-4444-4444-4444-444444444444',
        '99999999-9999-9999-9999-999999999999', 'Ajeno', 'ajeno@otradesarrolladora.mx', 'admin')
on conflict do nothing;

-- 🚨 Al menos DOS unidades en el proyecto histórico (el que trae `carga.sql`).
--
-- Hasta San Jerónimo (task 021 §11) esto lo daba gratis Ahuehuetes: su
-- consolidado siempre trae `unidades_venta`. `modelo_financiero_ai_v1` no
-- produce ninguna a propósito (la fuente de unidad para este formato sigue
-- sin decidirse), así que las secciones de escritura y cruce-de-unidades de
-- abajo truenan en cualquier corrida fresca sin este fixture — reproducido y
-- corregido aquí el 2-sep-2026, task 022 Fase C. Dos, no una: la sección de
-- "los dos huecos del análisis de mutación" prueba el cruce entre dos
-- unidades del MISMO proyecto, no solo entre proyectos. `on conflict do
-- nothing` por si el histórico algún día sí trae sus propias unidades.
insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, precio_lista)
select p.organizacion_id, p.id, etiqueta, 1000000
from canonico.proyectos p
join canonico.organizaciones o on o.id = p.organizacion_id
cross join (values ('FIXTURE-1'), ('FIXTURE-2')) as f(etiqueta)
where o.slug = 'riberalta'
  and p.slug <> 'proyecto-b'
  and not exists (
    select 1 from canonico.unidades_venta u where u.proyecto_id = p.id
  )
on conflict (proyecto_id, etiqueta) do nothing;

-- Segundo proyecto del tenant, para poder medir el alcance parcial. Sin él la
-- prueba no puede distinguir "ve lo suyo" de "ve todo".
insert into canonico.proyectos (id, organizacion_id, nombre, slug)
select '77777777-7777-7777-7777-777777777777', id, 'Proyecto Ajeno al Usuario', 'proyecto-b'
from canonico.organizaciones where slug = 'riberalta' on conflict do nothing;

-- Un proveedor que existe SOLO por un gasto del proyecto ajeno.
--
-- Es la contraparte del comprador ajeno de abajo, y prueba la rama que la 016
-- le agregó a `terceros_lectura`. Tiene que ser un tercero que no sea cliente ni
-- inversionista de nada: si lo fuera, entraría por alguna de las otras ramas y
-- la prueba mediría la rama equivocada.
insert into canonico.terceros (id, organizacion_id, es_cliente, nombre, rfc)
select '66666666-6666-6666-6666-666666666666', id, false,
       'Proveedor del Proyecto Ajeno', 'PAJ010101AAA'
from canonico.organizaciones where slug = 'riberalta' on conflict do nothing;

-- Un gasto y un comprador en el proyecto que la contadora NO alcanza.
insert into canonico.gastos (organizacion_id, proyecto_id, partida_id, monto, fecha, beneficiario_id, business_key)
select o.id, '77777777-7777-7777-7777-777777777777', p.id, 999999.00, current_date,
       '66666666-6666-6666-6666-666666666666', 'prueba:gasto-ajeno'
from canonico.organizaciones o, canonico.partidas p
where o.slug = 'riberalta' and p.organizacion_id = o.id
limit 1
on conflict do nothing;

insert into canonico.terceros (id, organizacion_id, es_cliente, nombre, rfc)
select '88888888-8888-8888-8888-888888888888', id, true, 'Comprador del Proyecto Ajeno', 'XAXX010101000'
from canonico.organizaciones where slug = 'riberalta' on conflict do nothing;

insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, cliente_id, precio_lista)
select o.id, '77777777-7777-7777-7777-777777777777', 'AJENA-1',
       '88888888-8888-8888-8888-888888888888', 1000000
from canonico.organizaciones o where o.slug = 'riberalta'
on conflict do nothing;

-- La contadora solo alcanza el proyecto histórico, NO el segundo.
insert into canonico.proyecto_acceso (usuario_id, proyecto_id)
select '22222222-2222-2222-2222-222222222222', id from canonico.proyectos
where organizacion_id = (select id from canonico.organizaciones where slug = 'riberalta')
  and id <> '77777777-7777-7777-7777-777777777777'
on conflict do nothing;

-- Se resuelve fuera de RLS para usarlo como objetivo desde otro tenant.
select id as gasto_objetivo from canonico.gastos
where business_key <> 'prueba:gasto-ajeno' limit 1 \gset
