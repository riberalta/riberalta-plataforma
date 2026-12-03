-- =============================================================================
-- 018 · Retirar RLS
-- =============================================================================
-- El último paso del task 019. La autorización vive desde la Fase 3 en
-- `lib/db/alcance.ts` y la migración 017 ya cerró PostgREST, así que estas 114
-- políticas no gobiernan nada: la aplicación conecta con el rol `postgres`, que
-- tiene `rolbypassrls`, y ningún otro rol alcanza los esquemas.
--
-- -----------------------------------------------------------------------------
-- 🚨 Por qué esta migración es la que más se piensa antes de correr
-- -----------------------------------------------------------------------------
-- **No hace falta para que nada funcione.** La 017 ya cerró la puerta; esto solo
-- retira una defensa que hoy está inactiva. Todo lo que se gana es dejar de
-- mantener 893 líneas de SQL que nadie ejerce, y que confunden a quien lea el
-- esquema creyendo que ahí vive el aislamiento.
--
-- Lo que se pierde es la defensa en profundidad. Mientras las políticas estén
-- puestas, un error futuro —alguien que vuelva a exponer un esquema, un rol mal
-- otorgado— se topa con ellas. Después de esto, la única frontera es la de
-- TypeScript.
--
-- Por eso el task 019 pide expresamente que **no se aplique hasta que la 017
-- lleve tiempo corriendo en producción**: mientras tanto, el camino de vuelta si
-- Drizzle falla es revertir la 017 y ya, sin tocar nada de esto.
--
-- -----------------------------------------------------------------------------
-- Lo que NO se toca
-- -----------------------------------------------------------------------------
-- Las funciones de alcance —`org_actual`, `rol_actual`, `proyectos_visibles`,
-- `puede_ver_costos`, `es_conexion_de_sistema`, `es_personal_interno`— **se
-- quedan**, y no por descuido: `puede_ver_costos()` la siguen invocando
-- `v_pyl` y `v_real_vs_presupuesto` en su `case when`, y borrarla dejaría esas
-- dos vistas rotas. Es lo que verifica `pruebas:transporte` cuando afirma que
-- `egresos_totales` no llega null.
--
-- `cerrar_version()` también se queda: escribe hechos bitemporales y no tiene
-- nada que ver con RLS.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Las políticas, en bucle
-- -----------------------------------------------------------------------------
-- En bucle y no una por una porque son 114 y escribirlas a mano garantizaría
-- que se olvide alguna. El catálogo sabe cuáles hay; el archivo, no.
do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname
      from pg_policies
     where schemaname in ('canonico', 'ingesta')
  loop
    execute format('drop policy if exists %I on %I.%I',
                   p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- El interruptor
-- -----------------------------------------------------------------------------
-- Se retira `force` además de `enable`. Dejar `enable` sin políticas convierte
-- cada tabla en invisible para todo rol que no evite RLS — que hoy sería solo la
-- aplicación, pero volvería la base imposible de inspeccionar con `psql` desde
-- cualquier otro rol, y el síntoma sería "no hay datos" en vez de un error.
do $$
declare t record;
begin
  for t in
    select schemaname, tablename
      from pg_tables
     where schemaname in ('canonico', 'ingesta')
  loop
    execute format('alter table %I.%I no force row level security',
                   t.schemaname, t.tablename);
    execute format('alter table %I.%I disable row level security',
                   t.schemaname, t.tablename);
  end loop;
end $$;

comment on schema canonico is
  'Esquema canónico. Desde la 018 el aislamiento NO vive aquí: la frontera de alcance está en lib/db/alcance.ts y se prueba con `npm run pruebas:alcance` (task 019). Las funciones org_actual/proyectos_visibles se conservan porque las vistas de lectura las invocan.';
