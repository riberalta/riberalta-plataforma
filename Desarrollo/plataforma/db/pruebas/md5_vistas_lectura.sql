-- md5 de cada vista de `lectura` — para demostrar que una migración de vistas no
-- cambia las cifras de los proyectos existentes (task 066, 050 y 052).
--
-- 🛑 SOLO contra una base desechable:
--
--   docker exec -i riberalta-desechable psql -U postgres -d riberalta -At -v ON_ERROR_STOP=1 \
--     < db/pruebas/md5_vistas_lectura.sql > antes.txt      # y otra vez después de la migración
--   diff antes.txt despues.txt
--
-- Dentro de UNA transacción que termina en ROLLBACK:
--  1. Le pone un presupuesto `baseline` sintético SIN partidas `financiamiento` a
--     cada proyecto que no sea Rubén Darío 71 (los de fixture no traen presupuesto,
--     y sin él `v_resumen_proyecto` nunca ejercita las columnas que usan el baseline).
--  2. Imprime `vista|filas|md5` de cada vista de `lectura`, sin las filas del
--     proyecto `ruben_dario_71` (cuyas cifras sí cambian con sus datos) y sin la
--     columna `forma_pago` (la 052 la agrega a v_trazabilidad_cobranza).
begin;

insert into canonico.presupuesto (organizacion_id, proyecto_id, partida_id, etiqueta_version, monto, origen, business_key)
select p.organizacion_id, p.id, pa.id, 'baseline',
       1000000 * row_number() over (partition by p.id order by pa.codigo), 'manual',
       'md5-presupuesto:' || pa.codigo
from canonico.proyectos p
join canonico.partidas pa on pa.organizacion_id = p.organizacion_id
where p.slug <> 'ruben_dario_71' and pa.naturaleza::text <> 'financiamiento';

create temp table md5_vistas (vista text, filas bigint, md5 text);

do $$
declare
  r record;
  rd71 uuid := (select id from canonico.proyectos where slug = 'ruben_dario_71');
begin
  for r in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'lectura' and c.relkind = 'v'
    order by c.relname
  loop
    execute format(
      $q$insert into md5_vistas
         select %L, count(*), md5(coalesce(string_agg(j::text, '|' order by j::text), ''))
         from (select to_jsonb(t) - 'forma_pago' as j from lectura.%I t) s
         where coalesce(j->>'proyecto_id', '') <> coalesce(%L, '')$q$,
      r.relname, r.relname, rd71::text);
  end loop;
end $$;

select vista || '|' || filas || '|' || md5 from md5_vistas order by vista;

rollback;
