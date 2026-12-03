-- =============================================================================
-- 014 · Expediente por unidad de venta
-- =============================================================================
-- Sale del task 017. Le da a `ingesta.documentos` lo único que le faltaba para
-- sostener un expediente por unidad: a qué unidad pertenece el archivo, y en
-- qué parte del expediente se pinta.
--
-- El número estaba reservado desde el 7-ago-2026 para "medios por unidad".
--
-- -----------------------------------------------------------------------------
-- Por qué aquí y no en una tabla nueva (Decisión B del task)
-- -----------------------------------------------------------------------------
-- `ingesta.documentos` ya tiene `ruta_storage`, `hash_sha256`, `bytes`,
-- `subido_por`, `subido_en`, `organizacion_id`, `proyecto_id` y `metadata`. Su
-- comentario dice "Todo archivo que entró al sistema": un render entró al
-- sistema. Una tabla nueva duplicaría media docena de columnas y dejaría **dos
-- lugares donde buscar qué archivos existen** — que es la forma exacta del bug
-- que este proyecto ya cometió dos veces con la pantalla y su CSV.
--
-- Y el task 009 (zona de carga de la ingesta) va a subir archivos igual. Una
-- sola historia de Storage, no dos.
--
-- -----------------------------------------------------------------------------
-- 🚨 Por qué un tipo NUEVO y no ampliar `tipo_documento` (Decisión C)
-- -----------------------------------------------------------------------------
-- `ingesta.tipo_documento` ya trae `pdf_contrato`, `imagen`, `otro`. Agregarle
-- `render`, `foto` y `plano` sería más corto **y no se podría revertir**:
-- Postgres no permite quitar un valor de un enum, así que deshacerlo obliga a
-- recrear el tipo y reescribir cada columna que lo use. Eso no es un rollback,
-- es una segunda migración con riesgo propio.
--
-- Un tipo nuevo se deja caer entero. Por eso `categoria_medio` nace aparte y
-- `tipo_documento` no se toca.
--
-- Las dos clasificaciones conviven porque responden preguntas distintas:
--   tipo       qué es el archivo para la ingesta (un Excel que se parsea)
--   categoria  dónde se pinta en el expediente
-- =============================================================================

-- -----------------------------------------------------------------------------
-- La categoría dentro del expediente
-- -----------------------------------------------------------------------------
create type ingesta.categoria_medio as enum (
  'render',      -- cómo va a quedar
  'foto',        -- cómo está hoy: avance, entrega
  'plano',       -- la distribución
  'documento'    -- contrato, escritura, ficha técnica
);

comment on type ingesta.categoria_medio is
  'Dónde se pinta un archivo dentro del expediente de la unidad. Distinto de ingesta.tipo_documento, que dice qué es el archivo para la ingesta.';

-- -----------------------------------------------------------------------------
-- El vínculo con la unidad
-- -----------------------------------------------------------------------------
-- Nulable a propósito: la inmensa mayoría de los documentos de hoy —los Excel
-- de la carga histórica— no pertenecen a ninguna unidad, y forzarlos a una sería
-- inventar un dato. Un documento con `unidad_venta_id` nulo sigue siendo lo que
-- siempre fue: un archivo del proyecto.
alter table ingesta.documentos
  add column unidad_venta_id uuid
    references canonico.unidades_venta(id) on delete cascade;

comment on column ingesta.documentos.unidad_venta_id is
  'A qué unidad de venta pertenece el archivo, si pertenece a alguna. Null en los documentos de proyecto, incluidos todos los de la carga histórica.';

-- `categoria` es nula en todo lo que ya existe y eso es correcto: los archivos
-- de la ingesta no son parte de ningún expediente. Se llena solo al subir por
-- el expediente.
alter table ingesta.documentos
  add column categoria ingesta.categoria_medio;

comment on column ingesta.documentos.categoria is
  'Solo para archivos del expediente de unidad. Null en los de ingesta.';

-- -----------------------------------------------------------------------------
-- Coherencia: un archivo del expediente necesita las dos cosas o ninguna
-- -----------------------------------------------------------------------------
-- Sin esto se podría guardar una categoría sin unidad —un render de nadie— o una
-- unidad sin categoría, que no sabría dónde pintarse. Las dos van juntas.
alter table ingesta.documentos
  add constraint documentos_expediente_completo
  check (
    (unidad_venta_id is null and categoria is null)
    or (unidad_venta_id is not null and categoria is not null)
  );

-- -----------------------------------------------------------------------------
-- Índice
-- -----------------------------------------------------------------------------
-- La consulta del expediente es "dame los archivos de esta unidad". Parcial
-- porque la enorme mayoría de las filas tiene `unidad_venta_id` nulo y no tiene
-- sentido indexarlas.
create index documentos_unidad_venta_idx
  on ingesta.documentos (unidad_venta_id)
  where unidad_venta_id is not null;

-- -----------------------------------------------------------------------------
-- 🚨 Nota sobre RLS
-- -----------------------------------------------------------------------------
-- `ingesta.documentos` tiene políticas desde la 008 y `force row level
-- security`. **Esta migración no les agrega nada, y es deliberado:** desde el
-- task 019 la frontera de autorización vive en `lib/db/alcance.ts`, y la 017 ya
-- cerró PostgREST. Las columnas nuevas quedan gobernadas por la misma frontera
-- de TypeScript que el resto del producto.
--
-- Las políticas existentes se quedan intactas porque la 018 —que las baja
-- todas— todavía no se aplica. Cuando se aplique, estas columnas no requieren
-- tratamiento distinto al de las demás.
