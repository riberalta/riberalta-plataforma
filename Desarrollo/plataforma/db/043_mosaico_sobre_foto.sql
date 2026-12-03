-- =============================================================================
-- 043 · Mosaico de unidades sobre la foto del edificio
-- =============================================================================
-- Task 047 (12-oct-2026), a pedido de Alex: el "plano de disponibilidad" del
-- resumen deja de ser una cuadrícula alfabética y pinta cada unidad sobre la
-- foto del edificio, en su lugar real — como el tablero que arma el cliente.
--
-- Dos piezas, ninguna financiera (reglas 2 y 3 no aplican):
--
-- 1. `proyectos.mosaico_ruta`: la imagen, en el bucket privado `expedientes`,
--    amarrada por `check` a `{id}/mosaico/{uuid}.(jpg|png|webp)` — mismo
--    candado que la portada (042). Se sirve por `/proyectos/[id]/mosaico`
--    después de comprobar el alcance.
-- 2. `unidades_venta.mosaico_x` / `mosaico_y`: la posición de la unidad sobre
--    esa imagen, en porcentaje (0–100) de ancho y alto. Las dos o ninguna.
--
-- Sin imagen o sin posiciones, la pantalla sigue con la cuadrícula de siempre.
-- =============================================================================

begin;

alter table canonico.proyectos
  add column mosaico_ruta text;

alter table canonico.proyectos
  add constraint proyectos_mosaico_ruta_propia
  check (
    mosaico_ruta is null
    or (
      mosaico_ruta like (id::text || '/mosaico/%')
      and mosaico_ruta ~ '^[0-9a-f-]{36}/mosaico/[0-9a-f-]{36}\.(jpg|png|webp)$'
    )
  );

comment on column canonico.proyectos.mosaico_ruta is
  'Ruta en el bucket privado expedientes ({id}/mosaico/{uuid}.ext) de la foto sobre la que se pinta el mosaico de unidades. Task 047.';

alter table canonico.unidades_venta
  add column mosaico_x numeric(5,2),
  add column mosaico_y numeric(5,2);

alter table canonico.unidades_venta
  add constraint unidades_venta_mosaico_posicion
  -- Ojo con los nulos: `5 between 0 and 100 and null between 0 and 100` da
  -- null, y un `check` deja pasar el null. Por eso la igualdad explícita de
  -- "¿es nula?" en las dos columnas va primero (lo agarró el protocolo).
  check (
    (mosaico_x is null) = (mosaico_y is null)
    and (mosaico_x is null or (mosaico_x between 0 and 100 and mosaico_y between 0 and 100))
  );

comment on column canonico.unidades_venta.mosaico_x is
  'Posición horizontal de la unidad sobre proyectos.mosaico_ruta, en % del ancho (0–100). Task 047.';
comment on column canonico.unidades_venta.mosaico_y is
  'Posición vertical de la unidad sobre proyectos.mosaico_ruta, en % del alto (0–100). Task 047.';

commit;
