import "server-only";

import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type {
  PgColumn,
  PgTable,
  PgUpdateSetSource,
  PgView,
  TableLikeHasEmptySelection,
} from "drizzle-orm/pg-core";
// Relativos y con extensión, no `@/lib/…`, y no es capricho: este módulo lo
// carga `lib/pruebas-alcance.ts` con `node --experimental-strip-types`, que no
// conoce el alias `@/`. Los imports de tipo sí pueden usarlo porque se borran al
// compilar; **los de valor no**. Misma razón que en `lib/inventario.ts`.
//
// Que la frontera sea cargable desde node no es un detalle de comodidad: es lo
// que permite probarla con dos usuarios contra una base real sin levantar Next.
import { db } from "./index.ts";
import {
  organizacionesInCanonico,
  proyectoAccesoInCanonico,
  proyectosInCanonico,
  usuariosInCanonico,
} from "./schema.ts";
import {
  alcanzaTodoElTenant,
  organizacionPermiteEditar,
} from "../permisos.ts";
// Los mismos dos convertidores que usa toda función de `lib/queries/`, y no una
// copia: la regla de que `sum()` puede ser NULL y `Number(null)` es 0 tiene que
// estar escrita una sola vez. No hay ciclo — `convertir.ts` no importa nada.
import { numero, numeroONull } from "../queries/convertir.ts";
import type { RolOrganizacion } from "@/lib/usuario";

/**
 * La frontera de autorización del producto — task 019 §8.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ EXISTE ESTE ARCHIVO
 * ---------------------------------------------------------------------------
 * Hasta el task 018, quién veía qué lo decidía Postgres: 114 políticas de RLS
 * sobre 24 tablas con `force row level security`, y 13 vistas de `lectura` con
 * `security_invoker` que heredaban ese filtro sin tener uno propio.
 *
 * El task 019 movió esa decisión aquí. `lib/db/index.ts` conecta con el rol
 * `postgres`, que tiene `rolbypassrls = true`: **ninguna política filtra ya
 * nada.** Un `select * from lectura.v_valor_proyecto` devuelve el portafolio de
 * todas las organizaciones.
 *
 * Con RLS, olvidar un filtro era imposible porque no había filtro que olvidar.
 * Sin RLS, olvidarlo no revienta: **devuelve de más, en silencio, cruzando
 * inquilinos.** Ese es el único modo de falla que importa, y este archivo está
 * construido para que el compilador lo impida en vez de la disciplina.
 *
 * ---------------------------------------------------------------------------
 * CÓMO LO IMPIDE
 * ---------------------------------------------------------------------------
 * Tres candados, y ninguno depende de que alguien se acuerde:
 *
 * 1. **`Alcance` lleva una marca privada** (`marcaDeAlcance`, un `unique symbol`
 *    que no se exporta). Un objeto con la forma correcta pero fabricado a mano
 *    NO es asignable a `Alcance`: falta la marca y no hay manera de escribirla
 *    desde fuera. El único constructor es `alcanceDeUsuarioId()`, que **deriva**
 *    el alcance de la base en vez de recibirlo, así que no puede conceder más de
 *    lo que el usuario ya tiene. Desde `app/` ni siquiera esa: ahí va
 *    `requiereSesion()` de `lib/usuario.ts`, que saca el id del JWT validado, y
 *    `eslint.config.mjs` impide la otra.
 *
 * 2. **Las seis puertas de este archivo son los únicos caminos a los datos**, y
 *    todas exigen un `Alcance` como primer parámetro. Aplican el `where` por
 *    dentro, antes de devolver el constructor de consulta; quien llame no puede
 *    quitarlo, solo agregarle condiciones.
 *
 *    | Puerta | Sobre | Qué hace |
 *    |---|---|---|
 *    | `seleccionarDe` | vistas de `lectura` | lee filas |
 *    | `contarEn`      | vistas de `lectura` | cuenta |
 *    | `agregarEn`     | vistas de `lectura` | cuenta y suma, en una consulta |
 *    | `seleccionarEn` | tablas              | lee filas |
 *    | `insertarEn`    | tablas              | crea |
 *    | `actualizarEn`  | tablas              | escribe |
 *
 *    Sumar una puerta es ampliar la superficie de la frontera. Tiene que ser un
 *    diff visible aquí y entrar al análisis de mutación de `pruebas:alcance`,
 *    no pasar como "una función de consulta más".
 *
 * 3. **`eslint.config.mjs` prohíbe importar `@/lib/db` fuera de `lib/db/`.** Sin
 *    ese candado, los dos anteriores se saltan escribiendo `db.select()` a
 *    secas. Es regla de lint y no de tipos porque TypeScript no tiene
 *    visibilidad por módulo; corre en la batería, así que falla en CI igual.
 *
 * La prueba de que el candado 1 y el 2 se sostienen está en
 * `lib/pruebas-alcance-tipos.ts`, que **debe fallar al compilar**.
 * ---------------------------------------------------------------------------
 */

/**
 * Marca privada. No se exporta y ese es todo su trabajo: sin ella, `Alcance`
 * sería un objeto estructural cualquiera y `{ proyectoIds: [...] }` escrito a
 * mano pasaría por bueno.
 */
declare const marcaDeAlcance: unique symbol;

/**
 * A qué datos alcanza el usuario en sesión. Se resuelve una vez por petición.
 *
 * `proyectoIds` es la lista completa y ya resuelta: no es un criterio que haya
 * que volver a evaluar, es el resultado. Si viene vacía, el usuario no alcanza
 * nada, y eso también es una respuesta válida —no un error— que las consultas
 * tienen que respetar devolviendo cero filas.
 */
export type Alcance = {
  readonly usuarioId: string;
  readonly organizacionId: string;
  readonly rolOrganizacion: RolOrganizacion;
  readonly proyectoIds: readonly string[];
  readonly [marcaDeAlcance]: true;
};

/**
 * Toda vista de `lectura.*` que se pueda acotar.
 *
 * 🚨 **La restricción es `proyectoId` y no `organizacionId` por un hecho medido,
 * no por diseño:** de las 13 vistas de `lectura`, las 13 exponen `proyecto_id` y
 * **ninguna expone `organizacion_id`** (verificado el 10-ago-2026 contra el
 * esquema introspectado). No lo necesitaban, porque RLS aplicaba la frontera de
 * inquilino en las tablas base.
 *
 * Por eso el aislamiento entre organizaciones queda **transitivo**: se sostiene
 * en que `proyectoIds` viene siempre de `alcanceDelUsuario()`, que sí filtra por
 * `organizacion_id`. Ese es el eslabón que RLS hacía innecesario y hoy hay que
 * cuidar a mano. Es lo que `pruebas:alcance` tiene que demostrar con dos
 * usuarios de organizaciones distintas.
 */
type VistaAcotable = PgView & { readonly proyectoId: PgColumn };

/**
 * Rodeo a una fricción de tipos de Drizzle, no a una regla de seguridad.
 *
 * `db.select().from()` tipa su parámetro como
 * `TableLikeHasEmptySelection<V> extends true ? DrizzleTypeError<…> : V`. Ese
 * condicional existe para rechazar subconsultas sin `returning`, y para
 * cualquier `PgView` resuelve a `V` — pero solo cuando `V` es un tipo concreto.
 * Dentro de una función genérica queda diferido, TypeScript no puede reducirlo y
 * rechaza el argumento aunque la rama imposible sea justamente la del error.
 *
 * Este alias reproduce esa misma firma para poder afirmarla en el punto de
 * llamada. **No afloja nada de la frontera**: no toca el `where`, ni el
 * `Alcance`, ni la marca. Y se verificó que **no pierde la inferencia de
 * columnas** — `seleccionarDe(alcance, vInventarioInLectura)` sigue devolviendo
 * filas con los nombres y tipos de esa vista, no `unknown`.
 */
type ParaFrom<V extends VistaAcotable> =
  TableLikeHasEmptySelection<V> extends true ? never : V;

/**
 * El `where` de alcance. Privado a propósito: si se exportara, alguien podría
 * componerlo con un `or` y anularlo.
 */
function fronteraDe(alcance: Alcance, vista: VistaAcotable): SQL {
  // Un usuario sin proyectos no ve nada, y hay que decirlo en SQL.
  //
  // No es defensa contra un caso raro: es el estado normal de un `usuario`
  // recién dado de alta al que todavía no se le asignó proyecto. Drizzle
  // traduce hoy `inArray(col, [])` a `false`, que es lo correcto, pero eso es
  // un detalle de implementación de la librería y aquí descansa la frontera
  // entre inquilinos. Se escribe explícito para no depender de que la próxima
  // versión lo siga haciendo igual.
  if (alcance.proyectoIds.length === 0) return sql`false`;

  return inArray(vista.proyectoId, [...alcance.proyectoIds]);
}

/**
 * Un `select` sobre una vista de `lectura`, con la frontera ya puesta.
 *
 * **Es la única forma de leer una vista de `lectura`.** Los filtros extra se
 * suman con `and` a la frontera; no la sustituyen ni la pueden aflojar. Los
 * `undefined` se ignoran, para poder pasar condiciones opcionales sin armar el
 * arreglo a mano en cada llamada.
 *
 * Devuelve el constructor de Drizzle sin terminar, así que encima se le puede
 * encadenar `orderBy`, `limit` y `offset` con normalidad.
 */
export function seleccionarDe<V extends VistaAcotable>(
  alcance: Alcance,
  vista: V,
  ...filtros: readonly (SQL | undefined)[]
) {
  return db
    .select()
    .from(vista as ParaFrom<V>)
    .where(and(fronteraDe(alcance, vista), ...filtros));
}

/**
 * `count(*)` sobre una vista de `lectura`, con la misma frontera.
 *
 * Existe aparte porque contar por `seleccionarDe(...).length` traería todas las
 * filas a Node para tirarlas — que es justo lo que hace hoy `totalMovimientos`
 * con la cabecera de PostgREST, y lo que este task puede dejar de hacer.
 */
export async function contarEn<V extends VistaAcotable>(
  alcance: Alcance,
  vista: V,
  ...filtros: readonly (SQL | undefined)[]
): Promise<number> {
  const [fila] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(vista as ParaFrom<V>)
    .where(and(fronteraDe(alcance, vista), ...filtros));

  // `count(*)` sobre cero filas devuelve 0, no NULL: aquí sí es un cero real.
  return fila?.total ?? 0;
}

/**
 * Conteo **y** sumas sobre una vista de `lectura`, en una sola consulta y con la
 * misma frontera — la sexta puerta. Task 008, Decisión 3.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ EXISTE, Y POR QUÉ NO ES DOS LLAMADAS
 * ---------------------------------------------------------------------------
 * El encabezado de `/trazabilidad` dice `455 movimientos · $254,076,484.16`
 * sobre el conjunto **filtrado**. Con paginación de servidor el componente solo
 * tiene 50 renglones, así que no puede sumarlo; y sumarlo aunque los tuviera
 * violaría la regla 2 del proyecto —ninguna métrica la calcula TypeScript—.
 *
 * Devuelve las dos cifras juntas **a propósito**: `contarEn()` más una suma
 * aparte son dos consultas, o sea dos transacciones y dos instantes. Ese
 * problema ya se pagó una vez aquí: `hayPresupuestoBaseline()` preguntaba en una
 * consulta si había baseline y traía las filas en otra, y si el baseline
 * desaparecía en medio la pantalla pintaba once partidas con 100 % de sobregiro.
 * Un encabezado que diga "455 movimientos" junto a la suma de 454 es la misma
 * clase de mentira, más barata de producir.
 *
 * ---------------------------------------------------------------------------
 * 🚨 POR QUÉ RECIBE COLUMNAS Y NO `SQL`
 * ---------------------------------------------------------------------------
 * La forma cómoda de escribir esto sería aceptar expresiones: `agregarEn(a, v,
 * { total: sql`sum(monto)` })`. **Sería un agujero.** Quien puede pasar `SQL`
 * arbitrario puede pasar `sql\`(select sum(monto) from canonico.gastos)\``, y esa
 * subconsulta no la toca el `where` de la frontera: devolvería el total de todas
 * las organizaciones desde dentro de la puerta que existe para impedirlo. Y sería
 * indetectable, porque una cifra agregada no se ve mal — se ve grande.
 *
 * Aceptando `PgColumn` lo único que se puede sumar es una columna de la propia
 * vista, que es justo lo que la frontera ya filtró. Una columna de otra tabla
 * falla ruidosamente: no está en el `FROM`, así que Postgres responde
 * `missing FROM-clause entry`.
 *
 * Por la misma razón solo hace **sumas**. `avg`, `min` y `max` no hacen falta
 * hoy, y agregarlos tiene que ser un diff visible en este archivo — el mismo
 * criterio que la lista de módulos autorizados de `eslint.config.mjs`.
 *
 * ---------------------------------------------------------------------------
 * Lo que devuelve, y por qué `null` no es `0`
 * ---------------------------------------------------------------------------
 * `filas` es un conteo: sobre cero filas es **0**, un cero real.
 * Cada suma es `number | null`: en Postgres `sum(x)` sobre cero filas es
 * **NULL**, no cero. Se conserva la distinción porque "no hay movimientos que
 * sumar" y "los movimientos suman cero" son afirmaciones financieras distintas,
 * y esta base ya codifica esa diferencia con `case when` en vez de `coalesce`.
 * Quien pinte el encabezado decide, con `filas` en la mano, si ese `null` se
 * muestra como `$0.00` o como `—`.
 */
export async function agregarEn<
  V extends VistaAcotable,
  C extends Record<string, PgColumn>,
>(
  alcance: Alcance,
  vista: V,
  sumas: C,
  ...filtros: readonly (SQL | undefined)[]
): Promise<{ filas: number } & { [K in keyof C]: number | null }> {
  if ("filas" in sumas) {
    // Colisionaría con el conteo y una de las dos cifras ganaría en silencio.
    throw new Error(
      "`filas` es el nombre del conteo en agregarEn(); usa otro para la suma.",
    );
  }

  const seleccion: Record<string, SQL> = { filas: sql`count(*)::int` };
  for (const [nombre, columna] of Object.entries(sumas)) {
    seleccion[nombre] = sql`sum(${columna})`;
  }

  // Sin `group by`, un agregado devuelve exactamente una fila siempre — también
  // cuando la frontera corta con `false`. Aun así se lee con `?.`: un cambio
  // futuro que agrupe no debe convertirse en un `undefined` silencioso.
  const [fila] = await db
    .select(seleccion)
    .from(vista as ParaFrom<V>)
    .where(and(fronteraDe(alcance, vista), ...filtros));

  // 🚨 La conversión no es adorno. `sum()` sobre `numeric` llega como **cadena**
  // por postgres-js, y aquí el compilador no lo señala como en `db.select()` de
  // columnas: estas expresiones son `sql` crudo y su tipo es `unknown`. Sin esto,
  // el encabezado concatenaría cadenas.
  const resultado: Record<string, number | null> = {
    filas: numero(fila?.filas ?? 0),
  };
  for (const nombre of Object.keys(sumas)) {
    resultado[nombre] = numeroONull(fila?.[nombre]);
  }

  return resultado as { filas: number } & { [K in keyof C]: number | null };
}

/**
 * Toda tabla de `canonico` que se pueda acotar para escritura.
 *
 * A diferencia de las vistas de `lectura`, las tablas **sí** llevan
 * `organizacion_id`, así que aquí la frontera entre inquilinos se puede aplicar
 * de frente en vez de heredarla del alcance. Se aplican las dos.
 */
type TablaAcotable = PgTable & {
  readonly id: PgColumn;
  readonly proyectoId: PgColumn;
  readonly organizacionId: PgColumn;
};

/** Igual que `ParaFrom`, para tablas. Ver el comentario de aquel. */
type ParaFromTabla<T extends TablaAcotable> =
  TableLikeHasEmptySelection<T> extends true ? never : T;

/**
 * La frontera sobre una tabla: organización **y** proyecto.
 *
 * A diferencia de las vistas, aquí sí existe `organizacion_id`, así que el
 * aislamiento entre inquilinos no queda transitivo — se dice de frente.
 */
function fronteraDeTabla(alcance: Alcance, tabla: TablaAcotable): SQL {
  if (alcance.proyectoIds.length === 0) return sql`false`;

  return and(
    // ⚠️ Este filtro es defensa en profundidad y **`pruebas:alcance` no lo puede
    // ejercer**, por construcción y no por descuido: `proyectoIds` sale siempre
    // de `proyectosAlcanzados()`, que ya filtra por organización, así que no
    // existe un `Alcance` legítimo cuyo proyecto pertenezca a otro inquilino.
    // Quitarlo no tumba ninguna aserción — medido el 10-ago-2026, dos veces: al
    // escribir `actualizarEn()` y al agregar el expediente.
    //
    // Se queda igual, y la razón es concreta: si `proyectosAlcanzados()` llegara
    // a tener un bug que dejara colar un id ajeno, esto sigue impidiendo la
    // lectura y la escritura. Ese escenario SÍ está cubierto, desde el otro
    // lado: mutar el `eq(organizacionId)` de `proyectosAlcanzados()` tumba 13
    // aserciones. Las dos capas se cubren mutuamente; ninguna se cubre sola.
    eq(tabla.organizacionId, alcance.organizacionId),
    inArray(tabla.proyectoId, [...alcance.proyectoIds]),
  )!;
}

/**
 * El rol que escribe, que antes exigía la política de la 011. Va como excepción
 * y no como cero filas a propósito: un `viewer` que llegue aquí es un error de
 * programación —la interfaz no debió ofrecerle el botón—, no un caso de uso.
 *
 * Exportada desde task 022 Fase D: `simularPromocion()`/`promoverCorrida()`
 * llaman a las funciones SQL de `ingesta.aplicar_corrida` directo (ver
 * `lib/ingesta/promocion.ts`), sin pasar por `actualizarEn()` — así que no
 * heredan gratis este candado como sí lo hacen `aprobarRenglon()` y el resto
 * de las acciones de revisión. Se llama a mano, antes de invocar el SQL.
 */
export function exigirRolQueEscribe(alcance: Alcance): void {
  if (!organizacionPermiteEditar(alcance.rolOrganizacion)) {
    throw new Error(
      `El rol ${alcance.rolOrganizacion} no escribe. La interfaz no debió ` +
        `ofrecer esta acción; revisa la guarda de la pantalla.`,
    );
  }
}

/**
 * Un `select` acotado sobre una **tabla** de `canonico` o `ingesta`.
 *
 * Hermana de `seleccionarDe()`, que solo sirve para las vistas de `lectura`. La
 * diferencia no es cosmética: las tablas **sí** llevan `organizacion_id`, así
 * que aquí la frontera entre inquilinos se aplica de frente y no heredada del
 * alcance. Se aplican las dos, igual que en `actualizarEn()`.
 *
 * ⚠️ **Casi nada debería usar esto.** La regla del proyecto es que las métricas
 * salen de `lectura.*`, y para eso está `seleccionarDe()`. Esto existe para lo
 * que no es una métrica: el registro de archivos del expediente (task 017), y en
 * su momento las corridas de ingesta.
 */
export function seleccionarEn<T extends TablaAcotable>(
  alcance: Alcance,
  tabla: T,
  ...filtros: readonly (SQL | undefined)[]
) {
  return db
    .select()
    .from(tabla as ParaFromTabla<T>)
    .where(and(fronteraDeTabla(alcance, tabla), ...filtros));
}

/**
 * Lo que el llamador propone de una fila: todo menos los dos que se imponen.
 *
 * Existe como alias desde el 12-ago-2026 porque ahora aparece dos veces en la
 * firma de `insertarEn()` —el caso de una fila y el de lote— y escribir el
 * `Omit` dos veces es cómo empiezan a separarse.
 */
type ValoresDe<T extends TablaAcotable> = Omit<
  T["$inferInsert"],
  "organizacionId" | "proyectoId"
>;

/**
 * Un `insert` acotado. **La única forma de crear una fila en una tabla de
 * proyecto.**
 *
 * ---------------------------------------------------------------------------
 * Acepta una fila o un lote — task 009, decisión de Alex del 12-ago-2026
 * ---------------------------------------------------------------------------
 * La ingesta escribe del orden de 1,200 renglones de staging por archivo, y una
 * fila por llamada son 1,200 viajes a la base dentro del techo de duración de
 * una función.
 *
 * Se eligió **extender esta puerta y no sumar una séptima**. La diferencia no es
 * de estilo: una `insertarVariosEn()` aparte dejaría el acotamiento —el
 * `exigirRolQueEscribe`, la comprobación de `proyectoId` contra el alcance y la
 * imposición de `organizacion_id`— escrito en dos lugares, que es el arranque
 * exacto del bug recurrente de este proyecto y el mismo argumento que documenta
 * `actualizarEn()`. La superficie de la frontera sigue siendo seis puertas.
 *
 * El precio se paga en `pruebas:alcance`: esta puerta ya la usan el expediente
 * (017) y las fechas de unidad (015), así que la sección 12 se amplió con un
 * lote **heterogéneo** —organización y proyecto ajenos en un elemento que no es
 * el primero— para matar la mutación de imponerlos una sola vez.
 *
 * El `proyectoId` no se toma del que venga en los valores y ya: **se verifica
 * contra el alcance antes de escribir**, y la organización se impone desde el
 * alcance en vez de aceptarse. Un `insert` es el único caso donde el llamador
 * propone el renglón entero, así que dejar que proponga también a qué inquilino
 * pertenece sería regalar la frontera.
 *
 * Devuelve el id creado.
 *
 * ---------------------------------------------------------------------------
 * Por qué `valores` va tipado contra la tabla y no como `Record`
 * ---------------------------------------------------------------------------
 * Con `Record<string, unknown>` el compilador aceptaba cualquier objeto, y
 * Drizzle **descarta en silencio** las claves que no son columnas: `values()`
 * copia el objeto entero, pero `buildInsertQuery` solo itera las columnas de la
 * tabla. Un `nombre_archivo` en vez de `nombreArchivo` compilaba, y de ahí
 * salían dos comportamientos:
 *
 * - Si la columna real es `not null`, revienta en Postgres. Ruidoso, tolerable.
 * - **Si acepta nulos, se escribe la fila con la columna vacía y nadie se
 *   entera.** Un `rutaStorage` perdido así deja un archivo que la pantalla
 *   ofrece y que la descarga responde 404 para siempre.
 *
 * `Omit<…, "organizacionId" | "proyectoId">` además dice en el tipo lo que el
 * cuerpo ya hacía: esos dos no se aceptan, se imponen.
 *
 * El `as never` de adentro se queda. No es el mismo problema: es la fricción de
 * inferencia de Drizzle en genéricos que documentan `ParaFrom`/`ParaFromTabla`
 * —tipar el argumento de `.values()` como `T["$inferInsert"]` da `TS2769`—.
 * Verificado contra `drizzle-orm` 0.45.2: el candado del llamador queda puesto,
 * que es donde ocurren los typos.
 */
export async function insertarEn<T extends TablaAcotable>(
  alcance: Alcance,
  tabla: T,
  proyectoId: string,
  valores: ValoresDe<T> | readonly ValoresDe<T>[],
): Promise<{ id: unknown }[]> {
  exigirRolQueEscribe(alcance);

  // No es "por si acaso": el proyectoId llega de un parámetro de ruta.
  if (!alcance.proyectoIds.includes(proyectoId)) {
    throw new Error(
      `El proyecto ${proyectoId} está fuera del alcance de ${alcance.usuarioId}.`,
    );
  }

  const lote = Array.isArray(valores) ? valores : [valores as ValoresDe<T>];

  // Un lote vacío es "no hay nada que escribir", no un error: una hoja sin
  // renglones es un caso normal de la ingesta. Se corta antes porque
  // `.values([])` no produce SQL válido.
  if (lote.length === 0) return [];

  // Ergonomía, no frontera: Postgres corta en 65535 parámetros por sentencia, y
  // sin esto el fallo llega como un error del driver a media extracción. No se
  // parte el lote por dentro **a propósito** — partirlo en varias sentencias
  // rompería la atomicidad en silencio, y medio lote escrito que llega a
  // promoción es doble conteo. Quien llama decide dónde cortar (por hoja, que es
  // lo que `renglones.hoja` ya permite).
  const columnas = Object.keys(lote[0] as object).length + 2;
  if (lote.length * columnas > 65535) {
    throw new Error(
      `El lote de ${lote.length} filas × ${columnas} columnas pasa el tope de ` +
        `65535 parámetros de Postgres. Pártelo antes de llamar; partirlo aquí ` +
        `dejaría de ser una sola transacción.`,
    );
  }

  return db
    .insert(tabla)
    .values(
      // 🚨 `map` sobre TODO el lote, y esa es la mutación que hay que matar.
      //
      // La forma natural de escribir esto mal es imponer la organización una
      // sola vez —sobre `lote[0]`, o fuera del map— y dejar que el resto de las
      // filas conserven la suya. **No revienta**: escribe la primera fila en el
      // inquilino correcto y las demás donde diga el llamador. Con 1,200
      // renglones de una ingesta, eso es 1,199 filas en otra organización y un
      // `insert` que devuelve éxito.
      //
      // `pruebas:alcance` §12b existe para eso: inserta un lote **heterogéneo**,
      // con organización y proyecto ajenos en un elemento que NO es el primero.
      lote.map((fila) => ({
        ...fila,
        // Se imponen, no se aceptan.
        organizacionId: alcance.organizacionId,
        proyectoId,
      })) as never,
    )
    .returning({ id: tabla.id });
}

/**
 * Un `update` acotado. **La única forma de escribir en una tabla de proyecto.**
 *
 * ---------------------------------------------------------------------------
 * Qué reemplaza
 * ---------------------------------------------------------------------------
 * Hasta el task 019, la política `unidades_venta_actualizacion` de la migración
 * 011 exigía dos cosas para dejar escribir: que el proyecto estuviera en
 * `proyectos_visibles()` y que el rol de organización fuera de los que escriben.
 * Sin RLS, las dos tienen que estar aquí — y **estar juntas**, porque separarlas
 * es exactamente cómo se olvida una.
 *
 * Un `where` incompleto en una lectura devuelve de más; en una escritura
 * **modifica datos de otro inquilino**. Por eso esta función no acepta que el
 * llamador aporte la frontera: la pone entera y lo suyo se une con `and`.
 *
 * ---------------------------------------------------------------------------
 * Cero filas NO es un error, y quien llame tiene que distinguirlo
 * ---------------------------------------------------------------------------
 * Devuelve los ids realmente escritos. Si viene vacío, o el id no existe o está
 * fuera del alcance — y las dos merecen el mismo mensaje al usuario, pero
 * ninguna merece un "guardado". Devolver éxito ahí sería la peor clase de
 * mentira: el usuario recarga y ve su captura desaparecida.
 */
export async function actualizarEn<T extends TablaAcotable>(
  alcance: Alcance,
  tabla: T,
  valores: PgUpdateSetSource<T>,
  ...filtros: readonly (SQL | undefined)[]
): Promise<{ id: unknown }[]> {
  // El rol de escritura, que antes exigía la política. Va como excepción y no
  // como cero filas a propósito: un `viewer` que llegue aquí es un error de
  // programación —la interfaz no debió ofrecerle el botón—, no un caso de uso.
  exigirRolQueEscribe(alcance);

  // Alcance vacío: `fronteraDeTabla` ya devuelve `false`, pero se corta antes
  // para no mandar a la base un `update` que se sabe que no toca nada.
  if (alcance.proyectoIds.length === 0) return [];

  // La MISMA frontera que la lectura, no una copia. Tenerla escrita dos veces
  // era el arranque exacto del bug recurrente de este proyecto: dos sitios que
  // dicen lo mismo hasta que uno cambia.
  return db
    .update(tabla)
    .set(valores)
    .where(and(fronteraDeTabla(alcance, tabla), ...filtros))
    .returning({ id: tabla.id });
}

/**
 * ¿El usuario alcanza este proyecto?
 *
 * Para que una página pueda responder 404 antes de consultar, en vez de pedir
 * datos y deducirlo de que vinieron vacíos. **No sustituye a la frontera**: las
 * consultas la aplican igual aunque alguien olvide llamar a esto.
 */
export function alcanzaProyecto(alcance: Alcance, proyectoId: string): boolean {
  return alcance.proyectoIds.includes(proyectoId);
}

/**
 * El alcance de un usuario dado, resuelto contra la base. `null` si no tiene
 * perfil en `canonico.usuarios` o si está desactivado.
 *
 * ---------------------------------------------------------------------------
 * 🚨 NO LA LLAMES DESDE `app/`. Ahí va `requiereSesion()` de `lib/usuario.ts`,
 * que saca el id de la sesión validada. `eslint.config.mjs` lo impide.
 * ---------------------------------------------------------------------------
 *
 * Existe porque el alcance tiene que poder resolverse **sin una petición HTTP**:
 * `lib/pruebas-alcance.ts` necesita construir el de dos usuarios distintos
 * contra una base desechable, y no hay sesión que valga ahí.
 *
 * **No es un portillo, y la diferencia importa:** no fabrica un alcance, lo
 * *deriva*. La organización, el rol y los proyectos salen de la base, así que
 * no puede conceder más de lo que ese usuario ya tiene. Lo único que permite es
 * preguntar por otro id — y por eso `app/` tiene prohibido llamarla: ahí el id
 * podría venir de la petición.
 */
export async function alcanceDeUsuarioId(
  usuarioId: string,
): Promise<Alcance | null> {
  const [perfil] = await db
    .select({
      organizacionId: usuariosInCanonico.organizacionId,
      rol: usuariosInCanonico.rol,
      activo: usuariosInCanonico.activo,
      organizacionActiva: organizacionesInCanonico.activo,
    })
    .from(usuariosInCanonico)
    .innerJoin(
      organizacionesInCanonico,
      eq(organizacionesInCanonico.id, usuariosInCanonico.organizacionId),
    )
    .where(eq(usuariosInCanonico.id, usuarioId))
    .limit(1);

  if (!perfil) return null;

  // Un usuario desactivado conserva su fila y su sesión puede seguir viva.
  // Con RLS, las políticas lo dejaban fuera; ahora hay que negarlo aquí. Es
  // justo el tipo de regla que la base aplicaba gratis y ahora hay que escribir.
  if (!perfil.activo) return null;

  // El kill switch del tenant — task 013 §2 Decisión 2. `organizaciones.activo`
  // existe desde la migración 002 pero no lo comprobaba nadie, ni bajo RLS
  // (`org_actual()` tampoco lo miraba) ni aquí: una organización desactivada
  // seguía resolviendo alcance normal para cualquier sesión ya abierta.
  if (!perfil.organizacionActiva) return null;

  const rolOrganizacion = perfil.rol as RolOrganizacion;

  return marcar({
    usuarioId,
    organizacionId: perfil.organizacionId,
    rolOrganizacion,
    proyectoIds: await proyectosAlcanzados(
      usuarioId,
      perfil.organizacionId,
      rolOrganizacion,
    ),
  });
}

/**
 * Traducción literal de `canonico.proyectos_visibles()` (008_rls.sql:24).
 *
 * Se conserva la equivalencia a propósito, incluida la excepción: `owner` y
 * `admin` —el `supervisor` del modelo de dos roles del task 016— alcanzan todos
 * los proyectos de su organización aunque no tengan fila en `proyecto_acceso`.
 *
 * ⚠️ **El `eq(organizacionId)` de las dos ramas es la frontera entre
 * inquilinos**, y es el único sitio del producto donde se aplica. Las 13 vistas
 * de `lectura` no exponen `organizacion_id`, así que no hay una segunda
 * oportunidad más adelante: si este filtro se cae, se cae el aislamiento
 * completo. No lo toques sin correr `pruebas:alcance`.
 */
async function proyectosAlcanzados(
  usuarioId: string,
  organizacionId: string,
  rolOrganizacion: RolOrganizacion,
): Promise<readonly string[]> {
  if (alcanzaTodoElTenant(rolOrganizacion)) {
    const filas = await db
      .select({ id: proyectosInCanonico.id })
      .from(proyectosInCanonico)
      .where(eq(proyectosInCanonico.organizacionId, organizacionId));

    return filas.map((fila) => fila.id);
  }

  const filas = await db
    .select({ id: proyectosInCanonico.id })
    .from(proyectosInCanonico)
    .innerJoin(
      proyectoAccesoInCanonico,
      eq(proyectoAccesoInCanonico.proyectoId, proyectosInCanonico.id),
    )
    .where(
      and(
        eq(proyectosInCanonico.organizacionId, organizacionId),
        eq(proyectoAccesoInCanonico.usuarioId, usuarioId),
      ),
    );

  return filas.map((fila) => fila.id);
}

/**
 * El único sitio donde se pone la marca. Privado, y por eso `Alcance` no se
 * puede fabricar desde fuera de este módulo.
 */
function marcar(datos: Omit<Alcance, typeof marcaDeAlcance>): Alcance {
  return datos as Alcance;
}
