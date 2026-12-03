-- =============================================================================
-- 021 · `ingesta` operable por la aplicación
-- =============================================================================
-- Sale del task 009, Fase 1. Es lo que le falta al esquema `ingesta` para que la
-- aplicación pueda escribirlo **por las puertas de `lib/db/alcance.ts`**, más
-- las columnas que la cola necesita para reencolar.
--
-- -----------------------------------------------------------------------------
-- 🚨 POR QUÉ EXISTE: hoy la ingesta no cabe por la frontera
-- -----------------------------------------------------------------------------
-- El task 019 movió la autorización de RLS a TypeScript, y el 009 decidió por
-- eso escribir el extractor en TypeScript: *"en TypeScript, la ingesta escribe
-- por `insertarEn()` como todo lo demás"*.
--
-- **Eso hoy es falso**, y lo es por una columna. El tipo `TablaAcotable` de
-- `lib/db/alcance.ts` exige `id`, `proyecto_id` y `organizacion_id`;
-- `ingesta.renglones` tiene `organizacion_id` y `corrida_id`, y nada más. Sin
-- `proyecto_id`, **ninguna de las seis puertas puede escribir un renglón de
-- staging** y el compilador lo rechaza en la primera línea del extractor.
--
-- Y sus dos hermanas fallan de la forma callada: `corridas.proyecto_id` y
-- `documentos.proyecto_id` aceptan nulos. `fronteraDeTabla()` acota con
-- `inArray(tabla.proyectoId, [...])`, o sea `proyecto_id in (...)`, y **en SQL
-- un NULL nunca pertenece a un IN**. Una corrida sin proyecto no da error:
-- queda invisible para toda lectura y fuera de todo `update`, en silencio.
--
-- Medido en producción el 12-ago-2026 antes de escribir esto: 0 corridas, 0
-- renglones, 1 documento, y **cero nulos** en las dos columnas. El `set not
-- null` no tiene nada que reparar. Se contó en vez de suponerlo, porque un solo
-- nulo tumba la migración a media aplicación.
--
-- -----------------------------------------------------------------------------
-- 🚨 El riesgo que introduce `renglones.proyecto_id`, y cómo se cierra
-- -----------------------------------------------------------------------------
-- La 011 resolvió el alcance de `renglones` **transitivamente**, justo porque no
-- tenía la columna: `renglones_lectura` mira `corrida_id in (select c.id from
-- ingesta.corridas c where c.proyecto_id in (...))`.
--
-- Al darle columna propia aparecen **dos fuentes de verdad para el mismo hecho**
-- —el proyecto del renglón y el de su corrida— y con ellas la posibilidad de que
-- discrepen. Un renglón que dijera pertenecer a un proyecto distinto del de su
-- corrida sería visible por un camino e invisible por el otro: exactamente el
-- bug recurrente de este proyecto (dos sitios que dicen lo mismo hasta que uno
-- cambia), pero sobre la frontera de aislamiento.
--
-- Se cierra **declarativamente y no con disciplina**: una llave foránea
-- compuesta `(corrida_id, proyecto_id) -> corridas (id, proyecto_id)`. Postgres
-- hace imposible el renglón que discrepa; no hay trigger que mantener ni regla
-- que recordar, y las dos lecturas quedan equivalentes por construcción.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Los dos `proyecto_id` que aceptan nulos
-- -----------------------------------------------------------------------------
-- Van primero porque la llave compuesta del paso 2 los necesita no nulos.
--
-- El `set not null` escanea la tabla y falla entero si encuentra uno. Es el
-- comportamiento que se quiere: mejor que no aplique a que aplique dejando
-- filas que la frontera no puede ver.
alter table ingesta.corridas
  alter column proyecto_id set not null;

comment on column ingesta.corridas.proyecto_id is
  'No nulo desde la 021: `fronteraDeTabla()` acota con `proyecto_id in (...)`, y un NULL nunca pertenece a un IN — la corrida quedaría invisible sin dar error.';

alter table ingesta.documentos
  alter column proyecto_id set not null;

comment on column ingesta.documentos.proyecto_id is
  'No nulo desde la 021, por la misma razón que en corridas.';

-- -----------------------------------------------------------------------------
-- 2. `renglones.proyecto_id` — la columna que faltaba
-- -----------------------------------------------------------------------------
-- Se agrega nulable, se rellena desde la corrida y se cierra. En producción la
-- tabla está vacía y el `update` no toca nada, pero se escribe igual: la serie
-- tiene que poder aplicarse desde cero sobre una base **con** datos, que es lo
-- que hace la desechable al cargar la migración histórica.
alter table ingesta.renglones
  add column proyecto_id uuid;

update ingesta.renglones r
   set proyecto_id = c.proyecto_id
  from ingesta.corridas c
 where c.id = r.corrida_id
   and r.proyecto_id is null;

alter table ingesta.renglones
  alter column proyecto_id set not null;

comment on column ingesta.renglones.proyecto_id is
  'De qué proyecto es el renglón. Sin esta columna la tabla no es TablaAcotable y ninguna puerta de lib/db/alcance.ts la puede escribir. Siempre igual al de su corrida: lo garantiza renglones_corrida_proyecto_fk.';

-- La llave compuesta que impide la discrepancia. Necesita un único sobre el lado
-- referenciado: `id` ya es la llave primaria, pero una FK compuesta exige un
-- único sobre **las dos** columnas juntas.
alter table ingesta.corridas
  add constraint corridas_id_proyecto_uk unique (id, proyecto_id);

comment on constraint corridas_id_proyecto_uk on ingesta.corridas is
  'Existe solo para que renglones pueda apuntar a (id, proyecto_id) y no pueda inventarse un proyecto distinto al de su corrida.';

alter table ingesta.renglones
  add constraint renglones_corrida_proyecto_fk
  foreign key (corrida_id, proyecto_id)
  references ingesta.corridas (id, proyecto_id)
  on delete cascade;

-- El índice que la FK compuesta necesita del lado que referencia. Sin él, borrar
-- una corrida obliga a un seq scan de `renglones` por cada fila borrada, y esta
-- es la tabla que va a crecer más rápido del esquema.
create index renglones_corrida_proyecto_idx
  on ingesta.renglones (corrida_id, proyecto_id);

-- -----------------------------------------------------------------------------
-- 3. Lo que la cola necesita para reencolar
-- -----------------------------------------------------------------------------
-- `intentos` y `ultimo_intento_en` son lo que distingue "lleva 40 s trabajando"
-- de "lleva 20 minutos muerta". Sin las dos, el barrido solo puede reencolar a
-- ciegas o no reencolar.
alter table ingesta.corridas
  add column intentos int not null default 0,
  add column ultimo_intento_en timestamptz;

comment on column ingesta.corridas.intentos is
  'Cuántas veces se ha disparado esta corrida. El tope (3) la manda a error: sin tope, una corrida que falla siempre por lo mismo se reencola cada 5 minutos para siempre.';

comment on column ingesta.corridas.ultimo_intento_en is
  'Cuándo se disparó el último paso. Nulo mientras la corrida no ha arrancado.';

-- `paso` es lo que permite reencolar **desde donde se quedó** y no desde el
-- principio. Va con `check` y no con enum a propósito: agregar un paso a un enum
-- es fácil y quitarlo es irreversible, y esta lista va a cambiar mientras el
-- extractor se escribe.
alter table ingesta.corridas
  add column paso text
    check (paso in ('registrar', 'detectar_firma', 'extraer', 'validar'));

comment on column ingesta.corridas.paso is
  'En qué paso va la corrida. Nulo antes de arrancar. Los cuatro son los T1..T4 del task 009 §8.';

-- El barrido pregunta "corridas en estado transitorio cuyo último intento es
-- viejo". Este índice es esa consulta.
create index corridas_barrido_idx
  on ingesta.corridas (estado, ultimo_intento_en)
  where estado in ('pendiente', 'extrayendo');

-- -----------------------------------------------------------------------------
-- 4. `documentos.modulo` — de dónde sale la columna "Módulo" del wireframe
-- -----------------------------------------------------------------------------
-- 🚨 **El módulo no se puede derivar del perfil**, y es la razón de que sea una
-- columna y no un join: cuando la firma del layout no se reconoce **no hay
-- perfil**, y la tarjeta igual tiene que saber a cuál pertenece el archivo para
-- pintar el error en el lugar correcto. Derivarlo del perfil deja precisamente
-- el caso de error sin dónde mostrarse.
--
-- Nulable: el único documento que existe hoy es la carga histórica, que no entró
-- por ninguna tarjeta, y los del expediente (017) tampoco tienen módulo. Forzar
-- uno sería inventar el dato.
alter table ingesta.documentos
  add column modulo text
    check (modulo in ('gastos', 'cobranza', 'inventario', 'presupuesto',
                      'obra', 'licencias', 'terreno', 'contratos'));

comment on column ingesta.documentos.modulo is
  'Por cuál de las ocho tarjetas de la zona de carga entró el archivo. Nulo en la carga histórica y en los archivos del expediente. No se deriva del perfil: cuando la firma no se reconoce no hay perfil y la tarjeta igual tiene que saber dónde pintar el error.';

-- -----------------------------------------------------------------------------
-- 5. Las políticas de RLS, releídas
-- -----------------------------------------------------------------------------
-- La 018 —que retira las 114 políticas— sigue **escrita y sin aplicar**, así que
-- `ingesta` conserva `force row level security` y sus políticas de la 011. Esta
-- migración no crea tablas, así que no hay política nueva que escribir, pero
-- `renglones` gana una columna dentro de un esquema gobernado y eso obliga a
-- releerlas:
--
--   renglones_lectura / _insercion / _actualizacion / _borrado
--     acotan por `organizacion_id` y por `corrida_id in (select c.id ...)`.
--     **Ninguna menciona `proyecto_id` de `renglones`**, así que ninguna cambia
--     de significado ni queda incoherente.
--
-- Y desde esta migración esas políticas y la frontera de TypeScript son
-- **equivalentes por construcción**: la transitiva por corrida y la directa por
-- columna no pueden diferir, porque `renglones_corrida_proyecto_fk` lo impide.
-- Se deja escrito para que el día que se aplique la 018 se sepa qué se pierde:
-- nada que la frontera no diga ya.
-- =============================================================================
