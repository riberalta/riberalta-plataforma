-- =============================================================================
-- 051 · Fachada comercial por proyecto: geometría como dato y vista de lectura
-- =============================================================================
--
-- Task 066, Fase 4 (4-dic-2026). La fachada comercial dibuja cada unidad de venta
-- en su lugar del edificio (cuerpo, nivel, orden) y la pinta con su estatus,
-- su % cobrado, etc. Hasta hoy ese "dónde va" vivía en código de un prototipo,
-- uno por proyecto. Esta migración lo vuelve DATO, para que Rubén Darío 71,
-- Reforma 2360 (cuerpos escalonados, niveles bajo banqueta) y Rancho Las Águilas
-- usen el mismo componente con distinta geometría.
--
-- Tres piezas:
--
--   1. `canonico.fachadas`: UNA geometría por proyecto (`jsonb`). La forma fuerte
--      se valida en TypeScript (`lib/fachada/geometria.ts`) antes de escribir;
--      aquí solo un `check` mínimo, para que un JSON sin `unidades` no entre ni
--      por una escritura que se salte el validador. Lleva `organizacion_id` y
--      `proyecto_id` (las puertas de `lib/db/alcance.ts` la acotan) y su RLS
--      como defensa en profundidad (la app se conecta con `postgres` y RLS no
--      filtra: la frontera real es el código, regla 5).
--
--   2. `canonico.unidades_venta.fachada_clave`: la clave de la unidad en la
--      geometría. Null = se usa la etiqueta. Existe para el día en que la
--      etiqueta de la base y la del plano no coincidan, sin renombrar unidades.
--      Única por proyecto cuando está presente.
--
--   3. `lectura.v_fachada_unidades`: lo que la fachada necesita saber de cada
--      unidad, ya calculado (regla 2: nada se almacena ni se calcula en la
--      pantalla). Cuelga de `v_unidades` y `v_cobranza_unidad` en vez de
--      recalcular: `cobrado`, `por_cobrar`, `cobrado_especie` y `pct_cobrado`
--      son exactamente los de esas vistas. `pct_cobrado` es `avance_pct` de
--      `v_cobranza_unidad` (caja + especie sobre el precio de lista; NULL sin
--      precio, no cero; puede pasar de 100). Los m² de contrato salen de los
--      componentes de la unidad de venta con el mismo criterio que
--      `v_unidades.m2_total`, pero separados en interior y exterior.
--
-- Sin datos comerciales en la geometría: la tabla no guarda precios, estatus ni
-- clientes. Todo eso llega por la vista.
--
-- No cambia ninguna vista existente. Rollback: `rollback/051_fachada_proyecto_down.sql`.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. canonico.fachadas
-- -----------------------------------------------------------------------------
create table canonico.fachadas (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references canonico.organizaciones(id) on delete cascade,
  proyecto_id      uuid not null references canonico.proyectos(id) on delete cascade,
  geometria        jsonb not null,
  version          int not null default 1,
  -- De dónde salió la geometría (archivo, plano, quién la capturó). Regla 3.
  fuente_ref       jsonb,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  constraint fachadas_proyecto_uk unique (proyecto_id),
  constraint fachadas_version_valida check (version >= 1),
  -- Forma mínima. La validación fuerte (referencias, números, claves) vive en
  -- lib/fachada/geometria.ts. `version` de la columna y del JSON coinciden.
  constraint fachadas_forma_minima check (
    jsonb_typeof(geometria) = 'object'
    and geometria ?& array['version', 'niveles', 'cuerpos', 'unidades']
    and jsonb_typeof(geometria -> 'niveles') = 'array'
    and jsonb_typeof(geometria -> 'cuerpos') = 'array'
    and jsonb_typeof(geometria -> 'unidades') = 'object'
    and (geometria -> 'version') = to_jsonb(version)
  )
);

create trigger t_fachadas_actualizado
  before update on canonico.fachadas
  for each row execute function canonico.tocar_actualizado_en();

comment on table canonico.fachadas is
  'Geometría de la fachada comercial de un proyecto (dónde va cada unidad), una por proyecto. jsonb validado en lib/fachada/geometria.ts; sin datos comerciales. Task 066 Fase 4.';
comment on column canonico.fachadas.geometria is
  'Cuerpos, niveles (admite negativos), unidades por clave, espacios comunes, contexto y medios (rutas de Storage). Nunca precios, estatus ni clientes.';
comment on column canonico.fachadas.fuente_ref is
  'De dónde salió la geometría: archivo o plano de origen (regla 3).';

alter table canonico.fachadas enable row level security;
alter table canonico.fachadas force row level security;

create policy fachadas_lectura on canonico.fachadas
  for select using (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
  );
create policy fachadas_insercion on canonico.fachadas
  for insert with check (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );
create policy fachadas_actualizacion on canonico.fachadas
  for update using (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  ) with check (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin','editor')
  );
create policy fachadas_borrado on canonico.fachadas
  for delete using (
    organizacion_id = canonico.org_actual()
    and proyecto_id in (select canonico.proyectos_visibles())
    and canonico.rol_actual() in ('owner','admin')
  );

-- -----------------------------------------------------------------------------
-- 2. unidades_venta.fachada_clave
-- -----------------------------------------------------------------------------
alter table canonico.unidades_venta
  add column fachada_clave text;

alter table canonico.unidades_venta
  add constraint unidades_venta_fachada_clave_limpia
  check (fachada_clave is null or (fachada_clave <> '' and fachada_clave = btrim(fachada_clave)));

-- Dos unidades del mismo proyecto no pueden reclamar el mismo lugar de la
-- geometría con una clave explícita.
create unique index unidades_venta_fachada_clave_uq
  on canonico.unidades_venta (proyecto_id, fachada_clave)
  where fachada_clave is not null;

-- La clave EFECTIVA (`coalesce(fachada_clave, etiqueta)`) tampoco puede repetirse
-- en el proyecto: una `fachada_clave = 'A-1'` chocaría con la etiqueta 'A-1' de
-- otra unidad y la vista daría dos filas con la misma clave. El índice único de
-- arriba no lo ve (solo compara fachada_clave con fachada_clave), así que lo
-- impide un trigger. Compara sin distinguir mayúsculas, con los espacios de los
-- extremos recortados y los internos colapsados (tabs y saltos de línea cuentan
-- como espacio), igual que `validarGeometria`. Efecto colateral buscado: dentro
-- de un proyecto ya no se pueden dar de alta etiquetas que solo difieren en
-- mayúsculas o espacios ('A 2' y 'a  2'). Universo: TODAS las filas de
-- `unidades_venta` del proyecto (las mismas que expone `v_unidades`: fusionadas
-- e inactivas incluidas). Solo vigila las filas que se insertan o cambian
-- etiqueta, fachada_clave o proyecto: una colisión que ya existiera de antes no
-- bloquea otras ediciones. El advisory lock por proyecto serializa dos altas
-- simultáneas que se pisarían.
create function canonico.vigilar_clave_fachada()
returns trigger
language plpgsql
as $$
declare
  -- ⚠️ Esta normalización y `normalizarClave` de lib/fachada/geometria.ts
  -- (trim + minúsculas + colapsar espacios internos) DEBEN cambiar juntas.
  v_clave text := lower(btrim(regexp_replace(coalesce(new.fachada_clave, new.etiqueta), '\s+', ' ', 'g')));
  v_otra  text;
begin
  perform pg_advisory_xact_lock(hashtextextended('fachada_clave:' || new.proyecto_id::text, 0));
  select o.etiqueta into v_otra
    from canonico.unidades_venta o
   where o.proyecto_id = new.proyecto_id
     and o.id <> new.id
     -- La misma etiqueta exacta ya la rechaza `unique (proyecto_id, etiqueta)` de la 004
     -- (y un `insert … on conflict do nothing` la resuelve en silencio): aquí solo se
     -- vigilan las que difieren en mayúsculas o espacios, para no romper el upsert.
     and o.etiqueta <> new.etiqueta
     and lower(btrim(regexp_replace(coalesce(o.fachada_clave, o.etiqueta), '\s+', ' ', 'g'))) = v_clave
   limit 1;
  if v_otra is not null then
    raise exception 'La clave de fachada "%" de la unidad "%" ya la usa la unidad "%" del mismo proyecto',
      v_clave, new.etiqueta, v_otra
      using errcode = 'unique_violation';
  end if;
  return new;
end $$;

create trigger t_unidades_venta_clave_fachada
  before insert or update of etiqueta, fachada_clave, proyecto_id on canonico.unidades_venta
  for each row execute function canonico.vigilar_clave_fachada();

comment on column canonico.unidades_venta.fachada_clave is
  'Clave de la unidad en canonico.fachadas.geometria. Null = se usa la etiqueta. Task 066 Fase 4.';

-- -----------------------------------------------------------------------------
-- 3. lectura.v_fachada_unidades
-- -----------------------------------------------------------------------------
create view lectura.v_fachada_unidades
with (security_invoker = true) as
select
  u.proyecto_id,
  u.unidad_venta_id,
  u.etiqueta,
  coalesce(uv.fachada_clave, u.etiqueta) as clave,
  u.estatus,
  u.precio_lista,
  u.cobrado,
  u.por_cobrar,
  c.cobrado_especie,
  -- % cobrado (caja + especie sobre el precio). NULL sin precio: no es cero.
  -- Misma base que `v_cobranza_unidad.avance_pct`; puede pasar de 100.
  c.avance_pct                           as pct_cobrado,
  m.m2_interior,
  m.m2_exterior,
  u.cliente
from lectura.v_unidades u
join lectura.v_cobranza_unidad c on c.unidad_venta_id = u.unidad_venta_id
join canonico.unidades_venta uv on uv.id = u.unidad_venta_id
left join lateral (
  -- m² de contrato: mismo criterio que v_unidades.m2_total (suma de los
  -- componentes, nulo = 0), separado en interior y exterior. Sin componentes: NULL.
  select sum(coalesce(f.m2_interior, 0)) as m2_interior,
         sum(coalesce(f.m2_exterior, 0)) as m2_exterior
  from canonico.unidad_venta_componente uvc
  join canonico.unidades f on f.id = uvc.unidad_id
  where uvc.unidad_venta_id = u.unidad_venta_id
) m on true;

comment on view lectura.v_fachada_unidades is
  'Por unidad de venta: lo que la fachada pinta. clave = coalesce(fachada_clave, etiqueta) es la llave hacia canonico.fachadas.geometria. pct_cobrado = v_cobranza_unidad.avance_pct (caja + especie sobre precio; NULL sin precio; puede pasar de 100). m2_* de contrato desde los componentes (NULL sin componentes). Task 066 Fase 4.';

grant select on lectura.v_fachada_unidades to authenticated, service_role;

commit;
