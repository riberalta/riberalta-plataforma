import { and, eq, inArray, isNull, sql } from "drizzle-orm";

/**
 * Pruebas de AISLAMIENTO de la frontera de alcance — task 019, Fase 2.
 *
 *   Desarrollo/plataforma/db/desechable.sh   # levanta, aplica la serie y monta
 *   npm run pruebas:alcance
 *   Desarrollo/plataforma/db/desechable.sh --tirar   # SIEMPRE: tiene PII real
 *
 * (`desechable.sh` hace por dentro el `docker run` con `pgvector/pgvector:pg15`,
 * el `aplicar.sh --con-shim --cargar` y el montaje. Escribirlo a mano era la
 * receta anterior y citaba `db/pruebas/prueba_rls.sql`, retirado el 10-ago.)
 *
 * ---------------------------------------------------------------------------
 * QUÉ ES ESTO Y QUÉ SUSTITUYE
 * ---------------------------------------------------------------------------
 * Es el reemplazo de `db/pruebas/prueba_rls.sql`, **retirado el 10-ago-2026**.
 * Aquella verificaba que las 114 políticas aíslan; cuando la migración 018 las
 * baje, no mediría nada. Esta verifica lo mismo —que ningún renglón cruza entre
 * organizaciones y que un `usuario` alcanza solo sus proyectos— pero contra la
 * frontera nueva, que vive en `lib/db/alcance.ts` y no en la base.
 *
 * Lo que sobrevivió de aquel archivo es su montaje, hoy en
 * `db/pruebas/montaje_aislamiento.sql`: **fixtures y ninguna aserción.**
 *
 * 🚨 **Sin esta prueba el task 019 no se cierra.** Es la condición que pone su
 * §14, y la razón es que sin RLS un `where` que falta no revienta: devuelve de
 * más, en silencio. `lib/pruebas-alcance-tipos.ts` demuestra que el descuido no
 * compila; esto demuestra que la frontera, además, aísla.
 *
 * Reutiliza ese montaje a propósito: dos organizaciones,
 * cuatro usuarios y un segundo proyecto que la contadora NO alcanza. Escribir
 * un fixture paralelo habría dejado dos definiciones de "aislado" que se
 * desincronizan.
 *
 * ---------------------------------------------------------------------------
 * 🛑 NUNCA CONTRA PRODUCCIÓN
 * ---------------------------------------------------------------------------
 * El montaje da de alta cuatro usuarios en `auth.users`, una segunda
 * organización, un comprador ficticio con PII y una unidad de venta. Esta
 * prueba además desactiva un usuario para comprobar que se le niega el alcance.
 * La guarda de abajo se niega a correr si la cadena de conexión huele a Supabase
 * gestionado — y se ejecuta **antes** de importar el cliente, para que ni
 * siquiera se abra la conexión.
 */

const URL_POR_OMISION = "postgres://postgres:desechable@localhost:55432/riberalta";

const url = process.env.DATABASE_URL ?? URL_POR_OMISION;

if (/supabase\.(co|com|net)|pooler\.supabase/i.test(url)) {
  console.error(
    "\n  🛑 DATABASE_URL apunta a una instancia gestionada de Supabase.\n" +
      "     Esta prueba escribe usuarios y PII de montaje: solo va contra una\n" +
      "     base desechable. Ver el encabezado de lib/pruebas-alcance.ts.\n",
  );
  process.exit(1);
}

// `lib/db/index.ts` lee DATABASE_URL al cargarse, así que se fija antes de
// importarlo — y se importa dinámicamente para que la guarda de arriba corra
// primero. Un `import` estático se evalúa antes que cualquier código del módulo.
process.env.DATABASE_URL = url;

const { db } = await import("./db/index.ts");
const {
  alcanceDeUsuarioId,
  seleccionarDe,
  seleccionarEn,
  contarEn,
  agregarEn,
  actualizarEn,
  insertarEn,
  alcanzaProyecto,
} = await import("./db/alcance.ts");
const {
  contratosObraInCanonico,
  documentoTextoInIngesta,
  documentosInIngesta,
  fachadasInCanonico,
  gastosInCanonico,
  proyectosInCanonico,
  unidadesVentaInCanonico,
  usuariosInCanonico,
  vContratosObraInLectura,
  vInventarioInLectura,
  vProveedoresInLectura,
  vTrazabilidadGastosInLectura,
  vCobranzaMensualInLectura,
  vCobranzaUnidadInLectura,
  vEstadoCuentaUnidadInLectura,
  vResumenProyectoInLectura,
  vFlujoMensualAcumuladoInLectura,
  vFachadaUnidadesInLectura,
} = await import("./db/schema.ts");
const { inventarioDeProyectos } = await import("./queries/lectura.ts");
const { proyectosVisibles, usuariosDeLaOrganizacion } = await import(
  "./queries/tenancy.ts"
);
const { archivoDelExpediente, expedienteDeUnidad } = await import(
  "./queries/expediente.ts"
);
const { documentoDeProyecto, documentosDeProyecto } = await import(
  "./queries/documentos.ts"
);
const { claveEnFachadaDeUnidad, fachadaConUnidades, fachadaConUnidadesYEstado, fachadaDelProyecto, fachadaParaMiniatura, proyectosConFachada, unidadesDeFachada } = await import("./queries/fachada.ts");
const { catalogoDeHerramientas } = await import("./asistente/herramientas.ts");
const { organizacionPermiteEditar } = await import("./permisos.ts");
const { contextoDeInterpretacion, documentoLibre, textoDeDocumento } = await import(
  "./queries/documentos-libres.ts"
);

// Los ids del montaje de `prueba_rls.sql`. Se citan y no se redescubren: si el
// montaje cambia, esta prueba tiene que romperse ruidosamente, no adaptarse en
// silencio a un fixture distinto.
const SUPERVISOR = "11111111-1111-1111-1111-111111111111";
const CONTADORA = "22222222-2222-2222-2222-222222222222";
const ADMIN = "33333333-3333-3333-3333-333333333333";
const AJENO = "44444444-4444-4444-4444-444444444444";
const PROYECTO_AJENO = "77777777-7777-7777-7777-777777777777";

// La organización vecina del montaje heredado, y lo que esta prueba le agrega
// para que su admin tenga alcance REAL en vez de vacío. Ver
// `montarLaOtraOrganizacion()`.
const ORG_AJENA = "99999999-9999-9999-9999-999999999999";
const PROYECTO_DE_LA_OTRA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SIN_PROYECTOS = "55555555-5555-5555-5555-555555555555";

// Documentos de prueba del expediente (task 017). Ids fijos para que el montaje
// sea idempotente y para poder cruzarlos entre proyectos a propósito.
const DOC_PROPIO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const DOC_AJENO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

/**
 * El documento hermano: **mismo proyecto y misma organización que `DOC_PROPIO`,
 * colgado de OTRA unidad.** Lo agregó el code review del 11-ago-2026.
 *
 * Sin él, el filtro `eq(unidadVentaId)` de `lib/queries/expediente.ts` no estaba
 * probado: la aserción que decía cubrirlo cruzaba con `DOC_AJENO`, que está en
 * un proyecto **fuera del alcance**, así que la cortaba el `inArray` de
 * `fronteraDeTabla()` antes de llegar al filtro de unidad. Quitar el
 * `eq(unidadVentaId)` de las dos consultas no tumbaba ninguna aserción.
 *
 * Y ese es justo el ataque que la ruta de descarga dice defender: un supervisor
 * abre P1-01 y pega el `documentoId` del contrato de P1-07. Mismo proyecto,
 * misma organización, PII de otro comprador.
 */
const DOC_HERMANO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

/**
 * Un `viewer` de la organización de Riberalta, con acceso al proyecto histórico.
 *
 * Existe para probar `exigirRolQueEscribe()` **sin mutar el rol de `ADMIN`**,
 * que es lo que hacía la sección 9: una corrida abortada a media sección dejaba
 * a `ADMIN` en `viewer`, su alcance caía a cero proyectos y la corrida siguiente
 * fallaba en la sección 1 señalando una fuga donde solo había residuo.
 */
const VIEWER = "66666666-6666-4666-8666-666666666666";

let fallas = 0;

function afirmar(descripcion: string, condicion: boolean): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
}

function igual(descripcion: string, esperado: unknown, obtenido: unknown): void {
  const ok = JSON.stringify(esperado) === JSON.stringify(obtenido);
  if (ok) {
    console.log(`  ✓ ${descripcion.padEnd(58)} ${JSON.stringify(obtenido)}`);
    return;
  }
  fallas += 1;
  console.log(
    `  ✗ ${descripcion}\n      esperado ${JSON.stringify(esperado)}\n      obtenido ${JSON.stringify(obtenido)}`,
  );
}

/**
 * Extensión del montaje que esta prueba necesita y `prueba_rls.sql` no tenía.
 *
 * ---------------------------------------------------------------------------
 * Por qué hace falta
 * ---------------------------------------------------------------------------
 * En el montaje heredado, "Otra Desarrolladora" **no tiene proyectos**, así que
 * el alcance de su admin viene vacío. Eso hacía que todas las aserciones de
 * aislamiento entre organizaciones pasaran por el **atajo de alcance vacío**
 * —`fronteraDe()` corta con `sql\`false\`` antes de filtrar nada— y no por el
 * `inArray` que es lo que de verdad separa inquilinos en producción.
 *
 * O sea: pasaban por el motivo equivocado. Con un proyecto y una unidad propios,
 * el otro inquilino tiene alcance real y las mismas aserciones ejercen el camino
 * que importa.
 *
 * Se agrega el quinto usuario —de la otra organización y **sin** acceso a
 * proyecto— para conservar el caso de alcance vacío, que también hay que probar.
 *
 * Va aquí y no en `prueba_rls.sql` porque ese archivo mide las políticas y se
 * retira en la Fase 5; esto mide la frontera nueva y se queda.
 */
async function montarLaOtraOrganizacion(): Promise<void> {
  await db.execute(sql`
    insert into canonico.proyectos (id, organizacion_id, nombre, slug)
    values (${PROYECTO_DE_LA_OTRA}, ${ORG_AJENA}, 'Proyecto de Otra Desarrolladora', 'proyecto-otra')
    on conflict (id) do nothing
  `);

  await db.execute(sql`
    insert into canonico.unidades_venta (organizacion_id, proyecto_id, etiqueta, precio_lista)
    select ${ORG_AJENA}::uuid, ${PROYECTO_DE_LA_OTRA}::uuid, 'OTRA-1', 500000
     where not exists (
       select 1 from canonico.unidades_venta
        where proyecto_id = ${PROYECTO_DE_LA_OTRA}::uuid and etiqueta = 'OTRA-1'
     )
  `);

  await db.execute(sql`
    insert into auth.users (id, email)
    values (${SIN_PROYECTOS}, 'sinproyectos@otradesarrolladora.mx')
    on conflict do nothing
  `);

  await db.execute(sql`
    insert into canonico.usuarios (id, organizacion_id, nombre, email, rol)
    values (${SIN_PROYECTOS}, ${ORG_AJENA}, 'Sin Proyectos', 'sinproyectos@otradesarrolladora.mx', 'editor')
    on conflict (id) do nothing
  `);

  // El `viewer` de Riberalta. Su fila de `proyecto_acceso` se pone en la
  // sección 12, que es donde se conoce el id del proyecto histórico.
  await db.execute(sql`
    insert into auth.users (id, email)
    values (${VIEWER}, 'viewer@riberalta.mx')
    on conflict do nothing
  `);

  await db.execute(sql`
    insert into canonico.usuarios (id, organizacion_id, nombre, email, rol)
    select ${VIEWER}, o.id, 'Viewer de Riberalta', 'viewer@riberalta.mx', 'viewer'
      from canonico.organizaciones o where o.slug = 'riberalta'
    on conflict (id) do nothing
  `);
}

async function main(): Promise<void> {
  console.log("\nAislamiento de la frontera de alcance — task 019 Fase 2\n");

  // -------------------------------------------------------------------------
  // Verificación del montaje. Un fixture a medias haría pasar la prueba
  // midiendo otra cosa — que es exactamente el fallo que documenta el
  // encabezado de prueba_rls.sql, cuando sus INSERT empezaron a fallar sin
  // abortar y los conteos en cero se cumplían por vacío.
  // -------------------------------------------------------------------------
  // El montaje propio va PRIMERO y es idempotente (`on conflict do nothing`),
  // para que los conteos de abajo valgan igual en la primera corrida y en la
  // décima. Una prueba que solo pasa contra base recién creada acaba
  // desactivándose.
  await montarLaOtraOrganizacion();

  const proyectos = await db
    .select({
      id: proyectosInCanonico.id,
      slug: proyectosInCanonico.slug,
      nombre: proyectosInCanonico.nombre,
      organizacionId: proyectosInCanonico.organizacionId,
    })
    .from(proyectosInCanonico);

  console.log("  Montaje");
  igual("proyectos en la base (las dos organizaciones)", 3, proyectos.length);
  afirmar(
    "existe el segundo proyecto de la primera organización",
    proyectos.some((p) => p.id === PROYECTO_AJENO),
  );
  afirmar(
    "y el de la segunda organización, para que su alcance no venga vacío",
    proyectos.some((p) => p.id === PROYECTO_DE_LA_OTRA),
  );

  // Por slug, no por exclusión: un proyecto extra en la base no cambia cuál es.
  const historico = proyectos.find((p) => p.slug === "san_jeronimo");
  if (!historico) throw new Error("No se encontró el proyecto histórico.");

  // -------------------------------------------------------------------------
  // 1. Los alcances, tal como los resuelve la frontera
  // -------------------------------------------------------------------------
  console.log("\n  1. Resolución del alcance");

  const deSupervisor = await alcanceDeUsuarioId(SUPERVISOR);
  const deContadora = await alcanceDeUsuarioId(CONTADORA);
  const deAjeno = await alcanceDeUsuarioId(AJENO);

  if (!deSupervisor || !deContadora || !deAjeno) {
    throw new Error("Algún usuario del montaje no resolvió alcance.");
  }

  igual(
    "supervisor (org admin) alcanza los 2 proyectos de su organización",
    2,
    deSupervisor.proyectoIds.length,
  );
  igual(
    "contadora (org editor) alcanza SOLO 1 — el de su proyecto_acceso",
    1,
    deContadora.proyectoIds.length,
  );
  afirmar(
    "y el que alcanza es el histórico, no el otro",
    deContadora.proyectoIds[0] === historico.id,
  );
  igual(
    "ajeno (admin de la otra organización) alcanza 1: el suyo",
    1,
    deAjeno.proyectoIds.length,
  );
  afirmar(
    "y NO es ninguno de los dos de la primera organización",
    !deAjeno.proyectoIds.includes(historico.id) &&
      !deAjeno.proyectoIds.includes(PROYECTO_AJENO),
  );
  igual(
    "el quinto usuario, sin proyecto_acceso, alcanza 0",
    0,
    (await alcanceDeUsuarioId(SIN_PROYECTOS))?.proyectoIds.length,
  );
  afirmar(
    "alcanzaProyecto() niega el proyecto ajeno a la contadora",
    !alcanzaProyecto(deContadora, PROYECTO_AJENO),
  );

  // -------------------------------------------------------------------------
  // 2. La frontera aplicada a una consulta real
  //
  // Es LA prueba del task. Con RLS, pedir un proyecto ajeno devolvía vacío
  // porque la base no lo daba. Ahora tiene que devolver vacío porque el `and`
  // de seleccionarDe() lo impide, sin que nadie lo escriba en la consulta.
  // -------------------------------------------------------------------------
  console.log("\n  2. La frontera sobre lectura.v_inventario");

  const inventarioSupervisor = await seleccionarDe(
    deSupervisor,
    vInventarioInLectura,
  );
  igual(
    "el supervisor ve 2 filas: las de SU organización, no las 3 de la vista",
    2,
    inventarioSupervisor.length,
  );
  afirmar(
    "y ninguna es la de la otra organización",
    inventarioSupervisor.every((f) => f.proyectoId !== PROYECTO_DE_LA_OTRA),
  );

  const inventarioContadora = await seleccionarDe(
    deContadora,
    vInventarioInLectura,
  );
  igual(
    "la contadora ve 1 fila, no las 2",
    1,
    inventarioContadora.length,
  );
  afirmar(
    "y no es la del proyecto ajeno",
    inventarioContadora.every((f) => f.proyectoId !== PROYECTO_AJENO),
  );

  // 🚨 Ésta es la aserción de aislamiento entre INQUILINOS, y ahora ejerce el
  // `inArray` de verdad: el ajeno tiene alcance real, así que no pasa por el
  // atajo de alcance vacío. Ve su fila y ninguna de las otras dos.
  const inventarioAjeno = await seleccionarDe(deAjeno, vInventarioInLectura);
  igual(
    "el de la otra organización ve 1 fila: la suya",
    1,
    inventarioAjeno.length,
  );
  afirmar(
    "y no es ninguna de la primera organización",
    inventarioAjeno.every(
      (f) => f.proyectoId !== historico.id && f.proyectoId !== PROYECTO_AJENO,
    ),
  );

  // -------------------------------------------------------------------------
  // 3. El intento explícito: pedir por id un proyecto que no se alcanza
  //
  // Esto es lo que un parámetro de ruta manipulado produciría. Antes lo
  // detenía RLS; ahora tiene que detenerlo el `and` de la frontera.
  // -------------------------------------------------------------------------
  console.log("\n  3. Pedir explícitamente un proyecto ajeno");

  const forzado = await inventarioDeProyectos(deContadora, [
    PROYECTO_AJENO,
  ]);
  igual(
    "la contadora pide el proyecto ajeno por id y recibe 0 filas",
    0,
    forzado.length,
  );

  const forzadoMixto = await inventarioDeProyectos(deContadora, [
    historico.id,
    PROYECTO_AJENO,
  ]);
  igual(
    "pide los dos y recibe solo el suyo",
    1,
    forzadoMixto.length,
  );
  afirmar(
    "la fila que recibe es la del proyecto que sí alcanza",
    forzadoMixto[0]?.proyecto_id === historico.id,
  );

  // -------------------------------------------------------------------------
  // 4. El alcance vacío no es un alcance abierto
  //
  // `inArray(col, [])` traduce hoy a `false`, pero la frontera no depende de
  // eso: `fronteraDe()` corta antes con un `sql\`false\``. Si algún día se
  // borrara ese corte y Drizzle cambiara de comportamiento, un usuario sin
  // proyectos podría acabar viendo todo. Aquí se mide.
  // -------------------------------------------------------------------------
  console.log("\n  4. Alcance vacío");

  const deSinProyectos = await alcanceDeUsuarioId(SIN_PROYECTOS);
  if (!deSinProyectos) throw new Error("El quinto usuario no resolvió alcance.");

  const vacio = await seleccionarDe(deSinProyectos, vInventarioInLectura);
  igual("un alcance de 0 proyectos devuelve 0 filas, no todas", 0, vacio.length);
  igual(
    "y contarEn() tampoco cuenta de más",
    0,
    await contarEn(deSinProyectos, vInventarioInLectura),
  );

  // -------------------------------------------------------------------------
  // 5. Usuario desactivado
  //
  // Con RLS, las políticas lo dejaban fuera. Sin RLS hay que negarlo en
  // TypeScript, y es el tipo de regla que la base aplicaba gratis.
  // -------------------------------------------------------------------------
  console.log("\n  5. Usuario desactivado");

  // ⚠️ `finally`, y no es formalismo. Esta sección apaga un usuario del montaje;
  // si el proceso muere entre el `false` y el `true` —una aserción que lanza, un
  // Ctrl-C—, `ADMIN` queda desactivado y **la corrida siguiente falla en la
  // sección 1**, señalando una fuga donde solo hay residuo de la anterior. El
  // autor ya aplicó esta lección al reinicio de `fechaVenta` en la sección 9 y
  // estas dos mutaciones se quedaron fuera; lo encontró el code review.
  try {
    await db
      .update(usuariosInCanonico)
      .set({ activo: false })
      .where(eq(usuariosInCanonico.id, ADMIN));

    const deDesactivado = await alcanceDeUsuarioId(ADMIN);
    afirmar("un usuario desactivado no resuelve alcance", deDesactivado === null);
  } finally {
    await db
      .update(usuariosInCanonico)
      .set({ activo: true })
      .where(eq(usuariosInCanonico.id, ADMIN));
  }

  const deReactivado = await alcanceDeUsuarioId(ADMIN);
  afirmar(
    "y al reactivarlo vuelve a resolverlo",
    deReactivado !== null && deReactivado.proyectoIds.length === 2,
  );

  // -------------------------------------------------------------------------
  // 6. Usuario inexistente
  // -------------------------------------------------------------------------
  console.log("\n  6. Usuario que no existe");

  const inventado = await alcanceDeUsuarioId(
    "00000000-0000-0000-0000-000000000000",
  );
  afirmar("un id sin perfil devuelve null, no un alcance vacío", inventado === null);

  // -------------------------------------------------------------------------
  // 7. contarEn() — la otra puerta de la frontera
  //
  // Hasta el Task 3.0 no la ejercía ninguna prueba, y eso es lo peligroso de
  // una función con papel de seguridad: `seleccionarDe()` podía estar bien y
  // `contarEn()` mal, y todo lo de arriba habría salido en verde igual. El
  // Task 3.1 la va a usar para `totalMovimientos`.
  // -------------------------------------------------------------------------
  console.log("\n  7. contarEn()");

  igual(
    "el supervisor cuenta 2 filas",
    2,
    await contarEn(deSupervisor, vInventarioInLectura),
  );
  igual(
    "la contadora cuenta 1, no 2",
    1,
    await contarEn(deContadora, vInventarioInLectura),
  );
  igual(
    "el de la otra organización cuenta 1: solo la suya",
    1,
    await contarEn(deAjeno, vInventarioInLectura),
  );
  igual(
    "contando solo el proyecto ajeno, la contadora obtiene 0",
    0,
    await contarEn(
      deContadora,
      vInventarioInLectura,
      inArray(vInventarioInLectura.proyectoId, [PROYECTO_AJENO]),
    ),
  );

  // -------------------------------------------------------------------------
  // 8. proyectosVisibles() — la lista del menú, portada en el Task 3.0
  //
  // Es lo que alimenta el selector de proyecto y la barra lateral. Antes la
  // acotaba RLS sobre `canonico.proyectos`; ahora el `inArray` del alcance.
  // -------------------------------------------------------------------------
  console.log("\n  8. proyectosVisibles()");

  const visiblesSupervisor = await proyectosVisibles(deSupervisor);
  const visiblesContadora = await proyectosVisibles(deContadora);
  const visiblesAjeno = await proyectosVisibles(deAjeno);

  igual("el supervisor lista 2 proyectos", 2, visiblesSupervisor.length);
  igual("la contadora lista 1", 1, visiblesContadora.length);
  igual("el de la otra organización lista 1: el suyo", 1, visiblesAjeno.length);
  afirmar(
    "y no lista ninguno de la primera organización",
    visiblesAjeno.every(
      (p) => p.id !== historico.id && p.id !== PROYECTO_AJENO,
    ),
  );
  afirmar(
    "el proyecto ajeno no aparece en la lista de la contadora",
    visiblesContadora.every((p) => p.id !== PROYECTO_AJENO),
  );
  afirmar(
    "y las filas traen nombre y rol, no solo el id",
    visiblesContadora[0]?.nombre.length > 0 &&
      visiblesContadora[0]?.rolProyecto === "miembro",
  );
  afirmar(
    "el supervisor obtiene rol en los dos, incluido el que no tiene en proyecto_acceso",
    visiblesSupervisor.every((p) => p.rolProyecto === "miembro"),
  );

  // -------------------------------------------------------------------------
  // 9. ESCRITURA — actualizarEn()
  //
  // Es el bloque que faltaba y el que más pesa. Un `where` incompleto en una
  // lectura devuelve de más; en una escritura **modifica datos de otro
  // inquilino**. Hasta el Task 3.2 estas aserciones vivían en `prueba_rls.sql`,
  // que mide las políticas — y las políticas ya no son la frontera.
  // -------------------------------------------------------------------------
  console.log("\n  9. Escritura acotada");

  // ⚠️ `orderBy` y no solo `limit(1)`: sin orden, Postgres no garantiza que este
  // select y el de la sección 10 devuelvan la MISMA fila, y entonces el reinicio
  // de `fechaVenta` de aquí abajo limpiaría una unidad y la aserción miraría
  // otra. La sección 13 además necesita que "la primera" sea estable para poder
  // pedir "la segunda".
  const [unidadPropia] = await db
    .select({ id: unidadesVentaInCanonico.id })
    .from(unidadesVentaInCanonico)
    .where(eq(unidadesVentaInCanonico.proyectoId, historico.id))
    .orderBy(unidadesVentaInCanonico.etiqueta)
    .limit(1);

  const [unidadAjena] = await db
    .select({ id: unidadesVentaInCanonico.id })
    .from(unidadesVentaInCanonico)
    .where(eq(unidadesVentaInCanonico.proyectoId, PROYECTO_AJENO))
    .orderBy(unidadesVentaInCanonico.etiqueta)
    .limit(1);

  if (!unidadPropia || !unidadAjena) {
    throw new Error("El montaje no dejó unidades en los dos proyectos.");
  }

  // ⚠️ Reinicio explícito, y no es higiene de más.
  //
  // Este bloque escribe, así que **la prueba ensucia el estado del que
  // depende**: la aserción "la unidad ajena sigue sin fecha" solo vale si
  // empieza en null. Sin esto, una corrida fallida —o un experimento de
  // mutación como los que verificaron esta prueba— deja el dato escrito y la
  // siguiente corrida falla por el motivo equivocado, señalando una fuga donde
  // solo hay un residuo. Lo detectó justamente la mutación.
  await db
    .update(unidadesVentaInCanonico)
    .set({ fechaVenta: null })
    .where(
      inArray(unidadesVentaInCanonico.id, [unidadPropia.id, unidadAjena.id]),
    );

  const escrituraPropia = await actualizarEn(
    deContadora,
    unidadesVentaInCanonico,
    { fechaVenta: "2026-01-15" },
    eq(unidadesVentaInCanonico.id, unidadPropia.id),
  );
  igual(
    "la contadora SÍ escribe en una unidad de su proyecto",
    1,
    escrituraPropia.length,
  );

  const escrituraAjena = await actualizarEn(
    deContadora,
    unidadesVentaInCanonico,
    { fechaVenta: "2026-01-15" },
    eq(unidadesVentaInCanonico.id, unidadAjena.id),
  );
  igual(
    "la contadora NO escribe en una unidad del proyecto ajeno",
    0,
    escrituraAjena.length,
  );

  // Y se comprueba en la base, no solo en el conteo devuelto: un `returning`
  // vacío con la fila igualmente modificada sería el peor de los mundos.
  const [ajenaDespues] = await db
    .select({ fechaVenta: unidadesVentaInCanonico.fechaVenta })
    .from(unidadesVentaInCanonico)
    .where(eq(unidadesVentaInCanonico.id, unidadAjena.id));
  afirmar(
    "y la unidad ajena sigue sin fecha en la base",
    ajenaDespues?.fechaVenta === null,
  );

  const escrituraDeOtraOrg = await actualizarEn(
    deAjeno,
    unidadesVentaInCanonico,
    { fechaVenta: "2026-01-15" },
    eq(unidadesVentaInCanonico.id, unidadPropia.id),
  );
  igual(
    "el de la otra organización no escribe nada",
    0,
    escrituraDeOtraOrg.length,
  );

  // El rol de escritura, que antes exigía la política de la 011.
  await db
    .update(usuariosInCanonico)
    .set({ rol: "viewer" })
    .where(eq(usuariosInCanonico.id, ADMIN));

  // Mismo `finally` que la sección 5, y por la misma razón: si esto muere a la
  // mitad, `ADMIN` queda como `viewer`, `alcanzaTodoElTenant('viewer')` es falso,
  // su alcance cae a cero proyectos y la corrida siguiente falla en la sección 1.
  let lanzo = false;
  try {
    const deViewer = await alcanceDeUsuarioId(ADMIN);
    // Sin esto, un `deViewer` nulo convertía el `deViewer!` de abajo en un
    // `TypeError` que el `catch` desnudo tragaba: `lanzo = true` y verde. La
    // aserción pasaba por cualquier excepción, no por la que dice medir.
    if (!deViewer) throw new Error("El admin degradado a viewer no resolvió alcance.");

    try {
      await actualizarEn(
        deViewer,
        unidadesVentaInCanonico,
        { fechaVenta: "2026-01-15" },
        eq(unidadesVentaInCanonico.id, unidadPropia.id),
      );
    } catch (error) {
      // Se comprueba CUÁL excepción: un typo de columna o la conexión caída
      // también lanzan, y no demuestran nada sobre el rol.
      lanzo = error instanceof Error && /no escribe/.test(error.message);
    }
  } finally {
    await db
      .update(usuariosInCanonico)
      .set({ rol: "admin" })
      .where(eq(usuariosInCanonico.id, ADMIN));
  }
  afirmar("un rol que no escribe lanza en vez de escribir en silencio", lanzo);

  // -------------------------------------------------------------------------
  // 10. EXPEDIENTE — task 017
  //
  // `ingesta.documentos` es una TABLA, así que entra por `seleccionarEn()` y no
  // por `seleccionarDe()`. Es la primera vez que el producto lee una tabla
  // acotada, y por eso hay que medirla aparte: la frontera de tabla aplica
  // organización Y proyecto, la de vista solo proyecto.
  //
  // 🚨 Aquí viven contratos y escrituras, o sea la PII más fuerte del sistema.
  // Si algo tenía que estar probado, es esto.
  // -------------------------------------------------------------------------
  console.log("\n  10. Expediente de unidad");

  // Mismo `orderBy` que la sección 9, y tiene que ser el mismo criterio: estas
  // dos consultas y aquellas dos deben traer la misma fila.
  const [unidadDelHistorico] = await db
    .select({ id: unidadesVentaInCanonico.id })
    .from(unidadesVentaInCanonico)
    .where(eq(unidadesVentaInCanonico.proyectoId, historico.id))
    .orderBy(unidadesVentaInCanonico.etiqueta)
    .limit(1);

  const [unidadDelAjeno] = await db
    .select({ id: unidadesVentaInCanonico.id })
    .from(unidadesVentaInCanonico)
    .where(eq(unidadesVentaInCanonico.proyectoId, PROYECTO_AJENO))
    .orderBy(unidadesVentaInCanonico.etiqueta)
    .limit(1);

  // Montaje idempotente: un archivo en cada proyecto, con ids fijos.
  for (const [docId, proyId, uniId] of [
    [DOC_PROPIO, historico.id, unidadDelHistorico!.id],
    [DOC_AJENO, PROYECTO_AJENO, unidadDelAjeno!.id],
  ] as const) {
    await db.execute(sql`
      insert into ingesta.documentos
        (id, organizacion_id, proyecto_id, unidad_venta_id, categoria, tipo,
         nombre_archivo, ruta_storage, bytes)
      select ${docId}, o.id, ${proyId}, ${uniId}, 'documento', 'otro',
             'contrato-de-prueba.pdf', ${proyId} || '/x/y.pdf', 1234
        from canonico.organizaciones o where o.slug = 'riberalta'
      on conflict (id) do nothing
    `);
  }

  const expedientePropio = await expedienteDeUnidad(
    deContadora,
    historico.id,
    unidadDelHistorico!.id,
  );
  igual(
    "la contadora ve el expediente de su unidad",
    1,
    expedientePropio.length,
  );

  const expedienteAjeno = await expedienteDeUnidad(
    deContadora,
    PROYECTO_AJENO,
    unidadDelAjeno!.id,
  );
  igual(
    "🚨 NO ve el expediente de la unidad del proyecto ajeno",
    0,
    expedienteAjeno.length,
  );

  igual(
    "el de la otra organización tampoco",
    0,
    (await expedienteDeUnidad(deAjeno, historico.id, unidadDelHistorico!.id))
      .length,
  );

  // El archivo suelto, que es lo que pide la ruta de descarga. Con solo el id
  // bastaría para encontrarlo; por eso la consulta pide las tres cosas.
  afirmar(
    "la contadora obtiene su archivo por id",
    (await archivoDelExpediente(
      deContadora,
      historico.id,
      unidadDelHistorico!.id,
      DOC_PROPIO,
    )) !== null,
  );
  afirmar(
    "🚨 NO obtiene el archivo ajeno aunque acierte el id del documento",
    (await archivoDelExpediente(
      deContadora,
      PROYECTO_AJENO,
      unidadDelAjeno!.id,
      DOC_AJENO,
    )) === null,
  );
  afirmar(
    "🚨 ni cruzando su propio proyecto con el id del documento ajeno",
    (await archivoDelExpediente(
      deContadora,
      historico.id,
      unidadDelHistorico!.id,
      DOC_AJENO,
    )) === null,
  );

  // Los Excel de la carga histórica están en la misma tabla y no son de nadie.
  const [excel] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(documentosInIngesta)
    .where(isNull(documentosInIngesta.categoria));
  afirmar(
    "los documentos de ingesta no se cuelan al expediente de ninguna unidad",
    Number(excel?.n) > 0 &&
      expedientePropio.every((a) => a.categoria === "documento"),
  );

  // -------------------------------------------------------------------------
  // 11. Contraste: RLS ya NO es lo que aísla
  //
  // La conexión es el rol `postgres`, con rolbypassrls. Si lo que aislara
  // fueran las políticas y no la frontera, este conteo saldría acotado. Sale
  // completo, y por eso las aserciones de arriba miden lo que dicen medir y no
  // el RLS que todavía está puesto.
  // -------------------------------------------------------------------------
  console.log("\n  11. Contraste — sin frontera se ve todo");

  const [crudo] = await db.execute<{ total: number }>(
    sql`select count(*)::int as total from lectura.v_inventario`,
  );
  igual(
    "sin frontera, la misma conexión ve las 3 filas de las 2 organizaciones",
    3,
    Number(crudo?.total),
  );

  // ⚠️ Lo que esta aserción NO demuestra, dicho aquí para que nadie la cite de
  // más: no distingue "RLS existe y la conexión lo evita" de "RLS no existe".
  // `aplicar.sh` itera `0*.sql`, así que la desechable ya trae la 018 aplicada y
  // ahí no hay políticas que evitar. Con `rolbypassrls` el conteo sale 3 en los
  // dos mundos. Lo que sí demuestra es lo único que importa: **la conexión ve
  // las dos organizaciones, así que cuando una consulta acotada devuelve menos,
  // es la frontera la que lo hizo.**

  // -------------------------------------------------------------------------
  // 12. insertarEn() — la puerta que CREA filas
  //
  // 🚨 Esta sección la agregó el code review del 11-ago-2026, y la agregó porque
  // `insertarEn()` no tenía ni una sola prueba: ni con dos organizaciones ni con
  // una. Tres mutaciones sobrevivían enteras —quitar `exigirRolQueEscribe()`,
  // quitar la comprobación de `proyectoIds`, e invertir el spread que impone la
  // organización— y la batería seguía en verde.
  //
  // La inversión del spread es la peor de las tres: convierte un `FormData` en
  // una escritura en otro inquilino, y es un cambio que alguien puede hacer con
  // la mejor intención ("dejemos que el llamador lo especifique").
  // -------------------------------------------------------------------------
  console.log("\n  12. insertarEn()");

  // El viewer alcanza el proyecto histórico: sin fila de acceso su alcance sería
  // vacío y la prueba del rol pasaría por el motivo equivocado.
  await db.execute(sql`
    insert into canonico.proyecto_acceso (usuario_id, proyecto_id, rol)
    values (${VIEWER}, ${historico.id}, 'miembro')
    on conflict do nothing
  `);

  const deViewerReal = await alcanceDeUsuarioId(VIEWER);
  if (!deViewerReal) throw new Error("El montaje no dejó al viewer con perfil.");
  igual(
    "el viewer alcanza el proyecto histórico (si no, lo de abajo no prueba nada)",
    1,
    deViewerReal.proyectoIds.length,
  );

  const unidadParaInsertar = unidadDelHistorico!.id;

  // --- El rol ---
  //
  // ⚠️ Con id fijo y borrado en `finally`, y no es ceremonia: **este bloque se
  // escribió para ser mutado.** Si alguien quita `exigirRolQueEscribe()` para
  // comprobar que la aserción cae, el insert deja de lanzar y **escribe de
  // verdad** un archivo en el expediente de la unidad. Sin esta limpieza esa
  // fila sobrevive a la corrida y la siguiente falla en la sección 10 contando
  // 2 archivos donde espera 1 — un fallo que parece una fuga y es residuo.
  //
  // Medido el 11-ago-2026 corriendo las cuatro mutaciones en serie: sin el
  // `finally`, tres de las cuatro arrastraban ese falso positivo.
  const DOC_DEL_VIEWER = "ffffffff-ffff-4fff-8fff-ffffffffffff";
  let lanzoPorRol = false;
  try {
    await insertarEn(deViewerReal, documentosInIngesta, historico.id, {
      id: DOC_DEL_VIEWER,
      unidadVentaId: unidadParaInsertar,
      categoria: "documento",
      tipo: "otro",
      nombreArchivo: "no-deberia-existir.pdf",
      rutaStorage: "x/y/no-deberia-existir.pdf",
      bytes: 1,
    });
  } catch (error) {
    // Se comprueba QUÉ excepción, no que haya habido una: un `catch` desnudo
    // convierte cualquier fallo —un typo de columna, la conexión caída— en
    // verde. Es el defecto que el review encontró en la sección 9.
    lanzoPorRol = error instanceof Error && /no escribe/.test(error.message);
  } finally {
    await db.execute(
      sql`delete from ingesta.documentos where id = ${DOC_DEL_VIEWER}`,
    );
  }
  afirmar("🚨 un viewer no puede insertar: exigirRolQueEscribe() lanza", lanzoPorRol);

  // --- El proyecto ---
  // Mismo `finally` y por la misma razón que arriba.
  const DOC_CRUZADO = "ffffffff-ffff-4fff-8fff-fffffffffffe";
  let lanzoPorProyecto = false;
  try {
    await insertarEn(deContadora, documentosInIngesta, PROYECTO_DE_LA_OTRA, {
      id: DOC_CRUZADO,
      unidadVentaId: null,
      categoria: null,
      tipo: "otro",
      nombreArchivo: "cruzado.pdf",
      rutaStorage: "x/y/cruzado.pdf",
      bytes: 1,
    });
  } catch (error) {
    lanzoPorProyecto =
      error instanceof Error && /fuera del alcance/.test(error.message);
  } finally {
    await db.execute(
      sql`delete from ingesta.documentos where id = ${DOC_CRUZADO}`,
    );
  }
  afirmar(
    "🚨 no se puede insertar en un proyecto de otra organización, aunque se " +
      "acierte el id: el proyectoId llega de un parámetro de ruta",
    lanzoPorProyecto,
  );

  // --- La organización, que es la que se impone y no se acepta ---
  const DOC_INYECTADO = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  await db.execute(sql`delete from ingesta.documentos where id = ${DOC_INYECTADO}`);

  await insertarEn(deContadora, documentosInIngesta, historico.id, {
    id: DOC_INYECTADO,
    // 🚨 El intento: mandar la organización ajena entre los valores. El spread
    // de `insertarEn()` la sobrescribe con la del alcance. Si alguien invierte
    // ese orden, esta aserción es lo único que lo detecta.
    organizacionId: ORG_AJENA,
    proyectoId: PROYECTO_DE_LA_OTRA,
    unidadVentaId: null,
    categoria: null,
    tipo: "otro",
    nombreArchivo: "inyectado.pdf",
    rutaStorage: "x/y/inyectado.pdf",
    bytes: 1,
  } as never);

  const [inyectado] = await db
    .select({
      organizacionId: documentosInIngesta.organizacionId,
      proyectoId: documentosInIngesta.proyectoId,
    })
    .from(documentosInIngesta)
    .where(eq(documentosInIngesta.id, DOC_INYECTADO));

  afirmar(
    "🚨 la organización se IMPONE desde el alcance: la inyectada se ignora",
    inyectado?.organizacionId !== ORG_AJENA,
  );
  igual(
    "🚨 y el proyecto también, tomado del parámetro ya verificado",
    historico.id,
    inyectado?.proyectoId,
  );

  await db.execute(sql`delete from ingesta.documentos where id = ${DOC_INYECTADO}`);

  // -------------------------------------------------------------------------
  // 12b. insertarEn() por LOTE — task 009, Fase 1
  //
  // 🚨 La puerta se amplió para que la ingesta pueda escribir ~1,200 renglones
  // sin 1,200 viajes a la base. Ampliar una puerta que ya usan el expediente
  // (017) y las fechas de unidad (015) obliga a demostrar que el acotamiento
  // sigue aplicándose **a cada elemento**, no solo al primero.
  //
  // La mutación que esta sección existe para matar:
  //
  //     lote.map(fila => ({ ...fila, organizacionId, proyectoId }))   correcto
  //     [{ ...lote[0], organizacionId, proyectoId }, ...lote.slice(1)]  MUTADO
  //
  // El mutado **no lanza y no revienta**: escribe la primera fila en el
  // inquilino correcto y las demás donde diga el llamador. Con un lote de una
  // ingesta, son 1,199 filas en otra organización y un `insert` en verde.
  //
  // Por eso el lote de abajo es **heterogéneo y el elemento envenenado NO es el
  // primero**. Un lote homogéneo, o uno con el veneno en la posición 0, deja la
  // mutación viva: medido antes de escribir esta sección.
  // -------------------------------------------------------------------------
  console.log("\n  12b. insertarEn() por lote");

  const LOTE_IDS = [
    "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
    "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
    "dddddddd-dddd-4ddd-8ddd-ddddddddddd3",
  ];

  const borrarLote = () =>
    db.execute(
      sql`delete from ingesta.documentos where id in (${sql.join(
        LOTE_IDS.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );

  await borrarLote();

  try {
    const creados = await insertarEn(
      deContadora,
      documentosInIngesta,
      historico.id,
      LOTE_IDS.map((id, i) => ({
        id,
        unidadVentaId: null,
        categoria: null,
        tipo: "otro" as const,
        nombreArchivo: `lote-${i}.pdf`,
        rutaStorage: `x/y/lote-${i}.pdf`,
        bytes: 1,
        // 🚨 El veneno va en el elemento 1 y 2, NUNCA en el 0. Si alguien
        // impone la organización solo sobre la primera fila, estas dos se
        // escriben en la organización ajena y las aserciones de abajo caen.
        ...(i > 0
          ? { organizacionId: ORG_AJENA, proyectoId: PROYECTO_DE_LA_OTRA }
          : {}),
      })) as never,
    );

    igual("el lote escribe las tres filas en una sola sentencia", 3, creados.length);

    const escritas = await db
      .select({
        id: documentosInIngesta.id,
        organizacionId: documentosInIngesta.organizacionId,
        proyectoId: documentosInIngesta.proyectoId,
      })
      .from(documentosInIngesta)
      .where(inArray(documentosInIngesta.id, LOTE_IDS));

    igual("y las tres se pueden leer de vuelta", 3, escritas.length);

    afirmar(
      "🚨 la organización se impone en TODOS los elementos, no solo en el primero",
      escritas.every((f) => f.organizacionId === deContadora.organizacionId),
    );
    afirmar(
      "🚨 y el proyecto también: ninguna fila del lote quedó en el ajeno",
      escritas.every((f) => f.proyectoId === historico.id),
    );

    // Redundante con las dos de arriba solo si el veneno estuviera en el primer
    // elemento. No lo está, y por eso esta aserción es la que distingue "se
    // impuso en todos" de "se impuso en el que revisé".
    const envenenada = escritas.find((f) => f.id === LOTE_IDS[2]);
    afirmar(
      "🚨 el ÚLTIMO elemento del lote —el más lejano al primero— tampoco cruzó",
      envenenada?.organizacionId === deContadora.organizacionId &&
        envenenada?.proyectoId === historico.id,
    );
  } finally {
    // Mismo `finally` y por la misma razón que la sección 12: este bloque se
    // escribió para ser mutado, y el mutado SÍ escribe filas.
    await borrarLote();
  }

  // Un lote vacío es "no hay nada que escribir" —una hoja sin renglones—, no un
  // error. Sin el corte, `.values([])` no produce SQL válido.
  const loteVacio = await insertarEn(
    deContadora,
    documentosInIngesta,
    historico.id,
    [],
  );
  igual("un lote vacío no escribe nada y no lanza", 0, loteVacio.length);

  // El rol se sigue exigiendo por lote: la rama nueva no puede saltarse la
  // comprobación que la de una fila sí hace.
  let loteLanzoPorRol = false;
  try {
    await insertarEn(deViewerReal, documentosInIngesta, historico.id, [
      {
        id: LOTE_IDS[0],
        unidadVentaId: null,
        categoria: null,
        tipo: "otro" as const,
        nombreArchivo: "lote-viewer.pdf",
        rutaStorage: "x/y/lote-viewer.pdf",
        bytes: 1,
      },
    ] as never);
  } catch (error) {
    loteLanzoPorRol = error instanceof Error && /no escribe/.test(error.message);
  } finally {
    await borrarLote();
  }
  afirmar("🚨 un viewer tampoco puede insertar por lote", loteLanzoPorRol);

  // -------------------------------------------------------------------------
  // 13. La rama de `proyecto_acceso`, y el documento hermano
  //
  // Dos huecos que el code review del 11-ago encontró con análisis de mutación,
  // y los dos tenían una aserción cerca que parecía cubrirlos.
  // -------------------------------------------------------------------------
  console.log("\n  13. Los dos huecos del análisis de mutación");

  // --- (a) El `eq(organizacionId)` de la rama del innerJoin ---
  //
  // `proyectosAlcanzados()` tiene dos ramas y solo la de owner/admin estaba
  // probada: quitarle el filtro de organización tumba 13 aserciones. Quitárselo
  // a la otra —la del `innerJoin` con `proyecto_acceso`, la que usa todo
  // `usuario` acotado— **no tumbaba ninguna**, porque la única usuaria que pasa
  // por ahí tiene su acceso a un proyecto de su propia organización.
  //
  // Y la fila cruzada es físicamente insertable: `canonico.proyecto_acceso` no
  // tiene ninguna restricción que ate usuario y proyecto a la misma
  // organización. La puede meter la pantalla de administración, un ETL, o un
  // bug — y entonces el único candado es ese `eq`.
  await db.execute(sql`
    insert into canonico.proyecto_acceso (usuario_id, proyecto_id, rol)
    values (${SIN_PROYECTOS}, ${historico.id}, 'miembro')
    on conflict do nothing
  `);

  const deSinProyectosConAccesoCruzado = await alcanceDeUsuarioId(SIN_PROYECTOS);
  igual(
    "🚨 una fila de proyecto_acceso que cruza organizaciones NO concede alcance",
    0,
    deSinProyectosConAccesoCruzado?.proyectoIds.length,
  );
  igual(
    "🚨 y por tanto tampoco ve una sola unidad del proyecto cruzado",
    0,
    (await seleccionarDe(deSinProyectosConAccesoCruzado!, vInventarioInLectura))
      .length,
  );

  // --- (b) El `eq(unidadVentaId)` del expediente ---
  //
  // Mismo proyecto, misma organización, otra unidad. Ver el comentario de
  // `DOC_HERMANO`.
  const [otraUnidadDelHistorico] = await db
    .select({ id: unidadesVentaInCanonico.id })
    .from(unidadesVentaInCanonico)
    .where(eq(unidadesVentaInCanonico.proyectoId, historico.id))
    .orderBy(unidadesVentaInCanonico.etiqueta)
    .offset(1)
    .limit(1);

  if (!otraUnidadDelHistorico) {
    throw new Error(
      "El proyecto histórico tiene una sola unidad: no se puede probar el " +
        "cruce entre unidades del mismo proyecto.",
    );
  }

  await db.execute(sql`
    insert into ingesta.documentos
      (id, organizacion_id, proyecto_id, unidad_venta_id, categoria, tipo,
       nombre_archivo, ruta_storage, bytes)
    select ${DOC_HERMANO}, o.id, ${historico.id}, ${otraUnidadDelHistorico.id},
           'documento', 'otro', 'contrato-de-otro-comprador.pdf',
           ${historico.id} || '/hermano/y.pdf', 1234
      from canonico.organizaciones o where o.slug = 'riberalta'
    on conflict (id) do nothing
  `);

  afirmar(
    "el supervisor sí obtiene el hermano por su propia unidad",
    (await archivoDelExpediente(
      deSupervisor,
      historico.id,
      otraUnidadDelHistorico.id,
      DOC_HERMANO,
    )) !== null,
  );

  afirmar(
    "🚨 NO obtiene el contrato de otra unidad DEL MISMO PROYECTO pegando su id " +
      "en la URL — el ataque que la ruta de descarga dice defender",
    (await archivoDelExpediente(
      deSupervisor,
      historico.id,
      unidadDelHistorico!.id,
      DOC_HERMANO,
    )) === null,
  );

  igual(
    "🚨 y el expediente de una unidad no lista los archivos de la de al lado",
    0,
    (await expedienteDeUnidad(deSupervisor, historico.id, unidadDelHistorico!.id))
      .filter((a) => a.id === DOC_HERMANO).length,
  );

  // -------------------------------------------------------------------------
  // 14. agregarEn() — la sexta puerta (task 008, Decisión 3)
  //
  // 🚨 Una suma que se escapa de la frontera es PEOR que una fila que se escapa,
  // y por eso esta sección existe desde el primer día de la puerta y no después.
  // Una fila ajena en pantalla se nota: trae una etiqueta que no es de este
  // proyecto. Un total que incluye los movimientos de otro inquilino **no se ve
  // mal, se ve grande** — y esta aplicación existe para que sus cifras se puedan
  // creer.
  //
  // El montaje sirve exactamente para esto: la contadora alcanza el proyecto
  // histórico y NO el ajeno, y el ajeno tiene un único gasto de 999,999.00
  // (`montaje_aislamiento.sql`). Así que la diferencia entre lo que suma el
  // supervisor y lo que suma la contadora tiene que ser ese gasto, exactamente.
  // -------------------------------------------------------------------------
  console.log("\n  14. agregarEn()");

  const MONTO_DEL_GASTO_AJENO = 999999;

  const deLaContadora = await agregarEn(
    deContadora,
    vTrazabilidadGastosInLectura,
    { total: vTrazabilidadGastosInLectura.monto },
  );

  const delSupervisor = await agregarEn(
    deSupervisor,
    vTrazabilidadGastosInLectura,
    { total: vTrazabilidadGastosInLectura.monto },
  );

  afirmar(
    "el total llega como número y no como cadena: sum(numeric) viene en texto " +
      "por postgres-js y aquí el compilador no lo señala",
    typeof deLaContadora.total === "number",
  );
  igual(
    "la contadora cuenta los movimientos de su proyecto",
    188,
    deLaContadora.filas,
  );
  igual(
    "y su total es el de la compuerta de validación",
    810389633.41,
    deLaContadora.total,
  );

  igual(
    "el supervisor cuenta uno más: el del proyecto que ella no alcanza",
    deLaContadora.filas + 1,
    delSupervisor.filas,
  );
  igual(
    "🚨 y suma exactamente ese gasto de más, ni un peso más ni uno menos",
    MONTO_DEL_GASTO_AJENO,
    Math.round(((delSupervisor.total ?? 0) - (deLaContadora.total ?? 0)) * 100) /
      100,
  );

  const delAjeno = await agregarEn(deAjeno, vTrazabilidadGastosInLectura, {
    total: vTrazabilidadGastosInLectura.monto,
  });
  igual("el de la otra organización no cuenta ninguno", 0, delAjeno.filas);
  afirmar(
    "🚨 y su total es null, no cero: 'no hay nada que sumar' no es 'suma cero'",
    delAjeno.total === null,
  );

  const deSinNada = await agregarEn(
    deSinProyectosConAccesoCruzado!,
    vTrazabilidadGastosInLectura,
    { total: vTrazabilidadGastosInLectura.monto },
  );
  igual("un alcance vacío tampoco agrega de más", 0, deSinNada.filas);

  // Los filtros SE SUMAN a la frontera, no la sustituyen. Es la misma propiedad
  // que ya se mide en seleccionarDe(), y hay que medirla otra vez aquí: cada
  // puerta compone su `where` por su cuenta.
  const contadoraPidiendoElAjeno = await agregarEn(
    deContadora,
    vTrazabilidadGastosInLectura,
    { total: vTrazabilidadGastosInLectura.monto },
    eq(vTrazabilidadGastosInLectura.proyectoId, PROYECTO_AJENO),
  );
  igual(
    "🚨 la contadora filtra por el proyecto ajeno y no agrega nada",
    0,
    contadoraPidiendoElAjeno.filas,
  );

  const supervisorPidiendoElAjeno = await agregarEn(
    deSupervisor,
    vTrazabilidadGastosInLectura,
    { total: vTrazabilidadGastosInLectura.monto },
    eq(vTrazabilidadGastosInLectura.proyectoId, PROYECTO_AJENO),
  );
  igual(
    "el supervisor sí, porque lo alcanza: el filtro acota, no autoriza",
    MONTO_DEL_GASTO_AJENO,
    supervisorPidiendoElAjeno.total,
  );

  // El conteo y la suma vienen de la MISMA consulta, y por eso no pueden
  // discrepar. Se comprueba contra la puerta que ya existía.
  igual(
    "el conteo coincide con contarEn(), que es otra consulta y otro camino",
    await contarEn(deContadora, vTrazabilidadGastosInLectura),
    deLaContadora.filas,
  );

  let choco = false;
  try {
    await agregarEn(deContadora, vTrazabilidadGastosInLectura, {
      filas: vTrazabilidadGastosInLectura.monto,
    });
  } catch (error) {
    choco = error instanceof Error && /es el nombre del conteo/.test(error.message);
  }
  afirmar(
    "una suma llamada `filas` choca con el conteo y se rechaza en vez de que " +
      "una de las dos cifras gane en silencio",
    choco,
  );

  // -------------------------------------------------------------------------
  // 15. Las vistas del task 006, porque una superficie nueva no queda cubierta
  //     por el hecho de que la batería pase
  //
  // Es lo que exige la checklist de datos desde el code review del 019: la
  // prueba medía 1 de 13 vistas, y con la migración 019 pasó a 1 de 15. Estas
  // dos traen nombres de compradores y montos por unidad, así que no son la
  // superficie que uno quiere dejar sin medir.
  // -------------------------------------------------------------------------
  console.log("\n  15. Las vistas de cobranza (task 006)");

  // ⚠️ Lo que se afirma es **de quién son las filas**, no cuántas.
  //
  // La primera versión de esta sección decía "el de la otra organización no ve
  // ni una fila" y fallaba — correctamente: `montarLaOtraOrganizacion()` le da
  // un proyecto con su unidad, así que **sí debe ver una, la suya**. Contar no
  // era la propiedad; la propiedad es que ninguna fila cruce.
  for (const [nombre, vista] of [
    ["v_cobranza_mensual", vCobranzaMensualInLectura],
    ["v_cobranza_unidad", vCobranzaUnidadInLectura],
  ] as const) {
    const delSupervisor = await seleccionarDe(deSupervisor, vista);
    const deLaContadora = await seleccionarDe(deContadora, vista);
    const delOtroInquilino = await seleccionarDe(deAjeno, vista);

    afirmar(
      `${nombre}: el supervisor ve filas (si no, lo de abajo no probaría nada)`,
      delSupervisor.length > 0,
    );
    afirmar(
      `🚨 ${nombre}: ninguna fila de la contadora es del proyecto que no alcanza`,
      deLaContadora.every((f) => f.proyectoId !== PROYECTO_AJENO),
    );
    // ⚠️ Sin exigir que vea alguna. En `v_cobranza_mensual` no ve NINGUNA, y es
    // correcto: su proyecto tiene una unidad pero ningún pago, así que no hay
    // mes que mostrar. Que la aserción no quede vacía lo garantiza el bloque de
    // abajo, que sí exige ver la suya en la vista donde le toca.
    afirmar(
      `🚨 ${nombre}: ninguna fila que ve el otro inquilino es ajena`,
      delOtroInquilino.every((f) => f.proyectoId === PROYECTO_DE_LA_OTRA),
    );
    afirmar(
      `🚨 ${nombre}: y el supervisor no ve ni una de la otra organización`,
      delSupervisor.every((f) => f.proyectoId !== PROYECTO_DE_LA_OTRA),
    );
    igual(
      `🚨 ${nombre}: un alcance vacío no ve nada`,
      0,
      await contarEn(deSinProyectosConAccesoCruzado!, vista),
    );
    igual(
      `${nombre}: y pedir el proyecto ajeno por id no lo abre`,
      0,
      (await seleccionarDe(deContadora, vista, eq(vista.proyectoId, PROYECTO_AJENO)))
        .length,
    );
  }

  // 🚨 La contraprueba de que lo de arriba no pasa por vacío: el otro inquilino
  // SÍ ve su propia unidad. Sin esto, "ninguna fila que ve es ajena" se
  // cumpliría igual si la frontera devolviera cero a todo el mundo — que es
  // exactamente el falso verde que este arnés existe para no dar.
  const suyas = await seleccionarDe(deAjeno, vCobranzaUnidadInLectura);
  igual(
    "🚨 y el otro inquilino sí ve la SUYA: la frontera acota, no apaga",
    1,
    suyas.length,
  );

  // -------------------------------------------------------------------------
  // 15b. El estado de cuenta por unidad (task 057, migración 045)
  //
  // Vista nueva sobre `plan_pagos` + `pagos_recibidos`, con funciones de
  // ventana: una fuga no se vería como una fila de más sino como un
  // `cubierto` calculado con el cobrado de OTRA unidad. El fixture sintético
  // no trae plan de pagos, así que se siembra uno en una unidad del proyecto
  // histórico y otro en la unidad del otro inquilino, con ids fijos
  // (idempotente), y se afirma lo mismo que en la 15: de quién son las filas.
  // -------------------------------------------------------------------------
  console.log("\n  15b. El estado de cuenta por unidad (task 057)");

  const [unidadPropiaParaPlan] = await db
    .select({ id: unidadesVentaInCanonico.id })
    .from(unidadesVentaInCanonico)
    .where(eq(unidadesVentaInCanonico.proyectoId, historico.id))
    .orderBy(unidadesVentaInCanonico.etiqueta)
    .limit(1);
  const [unidadDeLaOtraParaPlan] = await db
    .select({ id: unidadesVentaInCanonico.id })
    .from(unidadesVentaInCanonico)
    .where(eq(unidadesVentaInCanonico.proyectoId, PROYECTO_DE_LA_OTRA))
    .orderBy(unidadesVentaInCanonico.etiqueta)
    .limit(1);

  for (const [planId, orgSlugOId, proyId, uniId] of [
    ["0057aaaa-0000-4000-8000-000000000001", "riberalta", historico.id, unidadPropiaParaPlan!.id],
    ["0057aaaa-0000-4000-8000-000000000002", ORG_AJENA, PROYECTO_DE_LA_OTRA, unidadDeLaOtraParaPlan!.id],
  ] as const) {
    await db.execute(sql`
      insert into canonico.plan_pagos
        (id, organizacion_id, proyecto_id, unidad_venta_id, concepto, numero_pago,
         monto, fecha_programada, origen, business_key)
      select ${planId}::uuid, o.id, ${proyId}::uuid, ${uniId}::uuid, 'anticipo', 1,
             1000, '2020-01-01'::date, 'prueba', 'prueba:alcance:estado:1'
        from canonico.organizaciones o
       where o.slug = ${orgSlugOId} or o.id::text = ${orgSlugOId}
      on conflict (id) do nothing
    `);
  }

  {
    const vista = vEstadoCuentaUnidadInLectura;
    const delSupervisor = await seleccionarDe(deSupervisor, vista);
    const deLaContadora = await seleccionarDe(deContadora, vista);
    const delOtroInquilino = await seleccionarDe(deAjeno, vista);

    afirmar(
      "v_estado_cuenta_unidad: el supervisor ve filas (si no, lo de abajo no probaría nada)",
      delSupervisor.length > 0,
    );
    afirmar(
      "🚨 v_estado_cuenta_unidad: ninguna fila de la contadora es del proyecto que no alcanza",
      deLaContadora.every((f) => f.proyectoId !== PROYECTO_AJENO),
    );
    afirmar(
      "🚨 v_estado_cuenta_unidad: ninguna fila que ve el otro inquilino es ajena",
      delOtroInquilino.every((f) => f.proyectoId === PROYECTO_DE_LA_OTRA),
    );
    igual(
      "🚨 v_estado_cuenta_unidad: el otro inquilino sí ve la SUYA — la frontera acota, no apaga",
      1,
      delOtroInquilino.length,
    );
    afirmar(
      "🚨 v_estado_cuenta_unidad: y el supervisor no ve ni una de la otra organización",
      delSupervisor.every((f) => f.proyectoId !== PROYECTO_DE_LA_OTRA),
    );
    igual(
      "🚨 v_estado_cuenta_unidad: un alcance vacío no ve nada",
      0,
      await contarEn(deSinProyectosConAccesoCruzado!, vista),
    );
    igual(
      "v_estado_cuenta_unidad: y pedir el proyecto ajeno por id no lo abre",
      0,
      (await seleccionarDe(deContadora, vista, eq(vista.proyectoId, PROYECTO_AJENO))).length,
    );
  }

  // -------------------------------------------------------------------------
  // 15c. Documentos de proyecto (task 060, migración 046)
  //
  // El PDF de una licencia vive en `ingesta.documentos` sin unidad ni
  // categoría, ligado por `metadata`. La ruta `/proyectos/[p]/documento/[d]`
  // consulta por proyecto Y documento: con solo el id, el documento de otro
  // proyecto de la misma organización se entregaría. Se siembra uno en el
  // proyecto histórico y otro en el del otro inquilino, con ids fijos.
  // -------------------------------------------------------------------------
  console.log("\n  15c. Documentos de proyecto (task 060)");

  const DOC_PROYECTO_PROPIO = "0060aaaa-0000-4000-8000-000000000001";
  const DOC_PROYECTO_AJENO = "0060aaaa-0000-4000-8000-000000000002";
  for (const [docId, orgSlugOId, proyId] of [
    [DOC_PROYECTO_PROPIO, "riberalta", historico.id],
    [DOC_PROYECTO_AJENO, ORG_AJENA, PROYECTO_DE_LA_OTRA],
  ] as const) {
    await db.execute(sql`
      insert into ingesta.documentos
        (id, organizacion_id, proyecto_id, tipo, nombre_archivo, ruta_storage, bytes, metadata)
      select ${docId}::uuid, o.id, ${proyId}::uuid, 'pdf_licencia', 'licencia-de-prueba.pdf',
             ${proyId} || '/proyecto/' || ${docId} || '.pdf', 1234,
             '{"liga":"licencia","liga_id":"00000000-0000-4000-8000-000000000000","origen":"carga"}'::jsonb
        from canonico.organizaciones o
       where o.slug = ${orgSlugOId} or o.id::text = ${orgSlugOId}
      on conflict (id) do nothing
    `);
  }

  afirmar(
    "el supervisor obtiene el documento de proyecto de su proyecto",
    (await documentoDeProyecto(deSupervisor, historico.id, DOC_PROYECTO_PROPIO)) !== null,
  );
  afirmar(
    "🚨 el documento ajeno no se obtiene ni pidiéndolo por id con su proyecto",
    (await documentoDeProyecto(deSupervisor, PROYECTO_DE_LA_OTRA, DOC_PROYECTO_AJENO)) === null,
  );
  afirmar(
    "🚨 ni cruzando: el id propio con el proyecto ajeno, o el id ajeno con el propio",
    (await documentoDeProyecto(deSupervisor, PROYECTO_DE_LA_OTRA, DOC_PROYECTO_PROPIO)) === null &&
      (await documentoDeProyecto(deSupervisor, historico.id, DOC_PROYECTO_AJENO)) === null,
  );
  afirmar(
    "🚨 el otro inquilino obtiene el SUYO y no el nuestro",
    (await documentoDeProyecto(deAjeno, PROYECTO_DE_LA_OTRA, DOC_PROYECTO_AJENO)) !== null &&
      (await documentoDeProyecto(deAjeno, historico.id, DOC_PROYECTO_PROPIO)) === null,
  );
  afirmar(
    "🚨 la contadora, que no alcanza el proyecto ajeno, no ve su documento",
    (await documentoDeProyecto(deContadora, PROYECTO_AJENO, DOC_PROYECTO_PROPIO)) === null,
  );
  afirmar(
    "la lista del proyecto trae solo documentos CON liga (los Excel de la ingesta quedan fuera)",
    (await documentosDeProyecto(deSupervisor, historico.id)).every((d) => d.liga === "licencia"),
  );
  igual(
    "🚨 un alcance vacío no obtiene nada",
    null,
    await documentoDeProyecto(deSinProyectosConAccesoCruzado!, historico.id, DOC_PROYECTO_PROPIO),
  );
  // Decisión de Alex (13-oct): el inversionista entra como `viewer` y SÍ ve
  // licencias y sus PDF; los contratos de obra no. La ruta
  // `/proyectos/[p]/documento/[d]` corta la liga `contrato_obra` con
  // `organizacionPermiteEditar`; aquí se fija que un viewer real obtiene el
  // documento de licencia y que ese mismo rol NO pasa la guarda de obra.
  afirmar(
    "el viewer (inversionista) obtiene el documento de una licencia",
    (await documentoDeProyecto(deViewerReal, historico.id, DOC_PROYECTO_PROPIO)) !== null,
  );
  afirmar(
    "🚨 y ese rol no pasa la guarda de contratos de obra de la ruta",
    !organizacionPermiteEditar(deViewerReal.rolOrganizacion),
  );

  // -------------------------------------------------------------------------
  // 16. Contratos de obra (task 020, migración 024)
  //
  // Una tabla nueva **y** dos vistas nuevas, o sea superficie nueva de la
  // frontera por los dos lados. Y con un modo de falla que no tienen las otras
  // vistas: `v_proveedores` lleva funciones de ventana, así que aquí una fuga no
  // se ve como una fila de más — se ve como una **cifra** de más.
  // -------------------------------------------------------------------------
  console.log("\n  16. Contratos de obra (task 020)");

  const CONTRATO_PROPIO = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
  const CONTRATO_AJENO = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2";
  const CONTRATO_VECINO = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5";
  const PARTIDA_OTRA = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3";
  const TERCERO_OTRA = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4";

  const limpiarContratos = async () => {
    // Los gastos primero: `contrato_id` es `on delete set null`, pero el gasto
    // de montaje se borra entero.
    await db.execute(
      sql`delete from canonico.gastos where business_key like 'prueba:alcance:%'`,
    );
    await db.execute(
      sql`delete from canonico.contratos_obra where id in (${CONTRATO_PROPIO}, ${CONTRATO_AJENO}, ${CONTRATO_VECINO})`,
    );
  };

  await limpiarContratos();

  // Los ids de Ahuehuetes NO se citan como constantes: los genera el ETL con
  // `gen_random_uuid()` en cada carga, así que escribirlos aquí ataría la prueba
  // a una corrida concreta del `salida/carga.sql`. Se resuelven contra la base,
  // y si no hubiera ninguno la sección se caería ruidosamente en el `!` de
  // abajo en vez de insertar un contrato con llaves nulas.
  const [refDeAhuehuetes] = (await db.execute(sql`
    select g.beneficiario_id, g.partida_id
      from canonico.gastos g
     where g.proyecto_id = ${historico.id}
       and g.beneficiario_id is not null
       and g.conocido_hasta is null and g.vigente_hasta is null
     limit 1
  `)) as unknown as { beneficiario_id: string; partida_id: string }[];

  const BENEFICIARIO_DE_AHUEHUETES = refDeAhuehuetes!.beneficiario_id;
  const PARTIDA_DE_AHUEHUETES = refDeAhuehuetes!.partida_id;

  // La otra organización no tiene partidas ni terceros —`montarLaOtraOrganizacion()`
  // solo le da proyecto y unidad—, y `contratos_obra` los exige no nulos. Se
  // montan aquí para que la sección sea autocontenida: quien la lea ve de dónde
  // sale cada fixture sin ir a buscarlo a otra función.
  await db.execute(sql`
    insert into canonico.partidas (id, organizacion_id, codigo, nombre)
    values (${PARTIDA_OTRA}, ${ORG_AJENA}, 'OTRA-OBRA', 'Obra de la Otra')
    on conflict (id) do nothing
  `);
  await db.execute(sql`
    insert into canonico.terceros (id, organizacion_id, nombre, es_proveedor)
    values (${TERCERO_OTRA}, ${ORG_AJENA}, 'Constructora de la Otra', true)
    on conflict (id) do nothing
  `);
  // Un gasto de la otra organización, para que abajo se pueda exigir que SÍ ve
  // el suyo. Sin él, "ninguna fila que ve es ajena" se cumpliría por vacío —el
  // falso verde de la sección 15— porque su proyecto no tiene un solo gasto.
  await db.execute(sql`
    insert into canonico.gastos
      (organizacion_id, proyecto_id, partida_id, beneficiario_id, monto, fecha, business_key)
    values (${ORG_AJENA}, ${PROYECTO_DE_LA_OTRA}, ${PARTIDA_OTRA}, ${TERCERO_OTRA},
            123456.78, '2024-01-15', 'prueba:alcance:gasto-otra')
    on conflict do nothing
  `);

  try {
    // --- (a) La tabla, por las puertas de escritura ---
    const [creado] = await insertarEn(
      deContadora,
      contratosObraInCanonico,
      historico.id,
      {
        id: CONTRATO_PROPIO,
        terceroId: BENEFICIARIO_DE_AHUEHUETES,
        partidaId: PARTIDA_DE_AHUEHUETES,
        montoContratado: "1000000.00",
        businessKey: "prueba:alcance:contrato-propio",
      } as never,
    );
    afirmar("insertarEn() escribe un contrato en el proyecto propio", !!creado);

    // 🚨 La mutación que esta aserción mata: quitar el `inArray(proyectoId)` de
    // `fronteraDeTabla()`. Sin él, la contadora actualiza el contrato del
    // proyecto que no alcanza y `actualizarEn()` devuelve un id en vez de vacío.
    await db.execute(sql`
      insert into canonico.contratos_obra
        (id, organizacion_id, proyecto_id, tercero_id, partida_id, monto_contratado, business_key)
      values (${CONTRATO_AJENO}, ${ORG_AJENA}, ${PROYECTO_DE_LA_OTRA}, ${TERCERO_OTRA},
              ${PARTIDA_OTRA}, 2000000.00, 'prueba:alcance:contrato-ajeno')
    `);

    const intentoCruzado = await actualizarEn(
      deContadora,
      contratosObraInCanonico,
      { nota: "tocado desde otro inquilino" },
      eq(contratosObraInCanonico.id, CONTRATO_AJENO),
    );
    igual(
      "🚨 la contadora NO puede actualizar el contrato de la otra organización " +
        "ni pasándole el id exacto",
      0,
      intentoCruzado.length,
    );

    const propioLeido = await seleccionarEn(
      deContadora,
      contratosObraInCanonico,
      eq(contratosObraInCanonico.id, CONTRATO_AJENO),
    );
    igual(
      "🚨 y tampoco lo puede LEER por seleccionarEn()",
      0,
      propioLeido.length,
    );

    // 🚨 EL CONTRATO VECINO — mismo inquilino, proyecto que ella NO alcanza.
    //
    // Lo agregó el análisis de mutación del 13-ago-2026, y es la razón por la
    // que ese análisis existe. Las dos aserciones de arriba parecían cubrir el
    // acotamiento y **no cubrían el filtro de proyecto**: `CONTRATO_AJENO` vive
    // en otra ORGANIZACIÓN, así que a quien detienen es al `eq(organizacionId)`.
    // Medido: quitar `inArray(tabla.proyectoId, ...)` de `fronteraDeTabla()`
    // tumbaba 4 aserciones de la batería y **ninguna de esta sección**.
    //
    // `PROYECTO_AJENO` es de Riberalta —la organización de la contadora— y ella
    // no tiene fila en `proyecto_acceso` para él. Aquí el único que la detiene es
    // el filtro de proyecto, así que estas dos aserciones mueren con esa
    // mutación y con ninguna otra.
    await db.execute(sql`
      insert into canonico.contratos_obra
        (id, organizacion_id, proyecto_id, tercero_id, partida_id, monto_contratado, business_key)
      values (${CONTRATO_VECINO}, ${deContadora.organizacionId}, ${PROYECTO_AJENO},
              ${BENEFICIARIO_DE_AHUEHUETES}, ${PARTIDA_DE_AHUEHUETES},
              3000000.00, 'prueba:alcance:contrato-vecino')
    `);

    const vecinoActualizado = await actualizarEn(
      deContadora,
      contratosObraInCanonico,
      { nota: "tocado desde el proyecto vecino" },
      eq(contratosObraInCanonico.id, CONTRATO_VECINO),
    );
    igual(
      "🚨 la contadora NO puede actualizar el contrato de un proyecto de SU " +
        "organización que no alcanza",
      0,
      vecinoActualizado.length,
    );

    const vecinoLeido = await seleccionarEn(
      deContadora,
      contratosObraInCanonico,
      eq(contratosObraInCanonico.id, CONTRATO_VECINO),
    );
    igual("🚨 ni leerlo", 0, vecinoLeido.length);

    // Y la contraprueba: el supervisor, que sí alcanza los dos proyectos de
    // Riberalta, SÍ lo ve. Sin esto, las dos de arriba se cumplirían igual si la
    // frontera devolviera cero a todo el mundo.
    const vecinoDelSupervisor = await seleccionarEn(
      deSupervisor,
      contratosObraInCanonico,
      eq(contratosObraInCanonico.id, CONTRATO_VECINO),
    );
    igual(
      "y el supervisor SÍ lo ve, porque alcanza ese proyecto: acota, no apaga",
      1,
      vecinoDelSupervisor.length,
    );

    let contratoLanzoPorRol = false;
    try {
      await insertarEn(deViewerReal, contratosObraInCanonico, historico.id, {
        terceroId: BENEFICIARIO_DE_AHUEHUETES,
        partidaId: PARTIDA_DE_AHUEHUETES,
        montoContratado: "1.00",
        businessKey: "prueba:alcance:contrato-viewer",
      } as never);
    } catch (error) {
      contratoLanzoPorRol =
        error instanceof Error && /no escribe/.test(error.message);
    }
    afirmar("🚨 un viewer no puede capturar un contrato", contratoLanzoPorRol);

    // --- (b) La llave foránea compuesta, que es una frontera de la BASE ---
    //
    // No la aplica `lib/db/alcance.ts` y por eso se prueba aquí: `actualizarEn()`
    // acota **el gasto** por organización y proyecto, pero nada mira a qué
    // proyecto pertenece el `contrato_id` que se le escribe. Sin la llave
    // compuesta de la 024, un gasto de Ahuehuetes podría colgar del contrato de
    // otro inquilino y su monto se sumaría al `pagado` de aquél — dinero
    // cruzando organizaciones, en silencio.
    let fkCompuestaRechazo = false;
    try {
      await db.execute(sql`
        update canonico.gastos set contrato_id = ${CONTRATO_AJENO}
         where proyecto_id = ${historico.id}
           and id = (select id from canonico.gastos where proyecto_id = ${historico.id} limit 1)
      `);
    } catch (error) {
      // ⚠️ El mensaje de Postgres NO está en `.message`, está en `.cause`.
      //
      // Medido el 13-ago-2026 con drizzle-orm 0.45.2: `db.execute()` envuelve el
      // fallo en un `DrizzleQueryError` cuyo `.message` es
      // `"Failed query: update canonico.gastos ..."` —el SQL, no el error— y deja
      // el `PostgresError` original en `.cause`.
      //
      // Es una trampa con nombre: una aserción que solo mire `.message` reporta
      // que la protección NO actuó justo cuando sí actuó. Esta falló en la
      // dirección segura; una escrita al revés ("no debe lanzar") habría dado
      // verde sin probar nada.
      fkCompuestaRechazo = /gastos_contrato_proyecto_fk|foreign key/i.test(
        `${(error as Error)?.message} ${((error as Error)?.cause as Error)?.message}`,
      );
    }
    afirmar(
      "🚨 la BASE impide ligar un gasto al contrato de otro proyecto " +
        "(gastos_contrato_proyecto_fk)",
      fkCompuestaRechazo,
    );

    // --- (c) `v_contratos_obra`, la vista ---
    const contratosDeLaContadora = await seleccionarDe(
      deContadora,
      vContratosObraInLectura,
    );
    const contratosDelAjeno = await seleccionarDe(
      deAjeno,
      vContratosObraInLectura,
    );

    afirmar(
      "🚨 v_contratos_obra: ninguna fila de la contadora es de otro proyecto",
      contratosDeLaContadora.every((f) => f.proyectoId === historico.id),
    );
    afirmar(
      "🚨 v_contratos_obra: ninguna fila que ve el otro inquilino es ajena",
      contratosDelAjeno.every((f) => f.proyectoId === PROYECTO_DE_LA_OTRA),
    );
    // La contraprueba de que lo de arriba no pasa por vacío.
    igual(
      "🚨 y el otro inquilino sí ve el SUYO: la frontera acota, no apaga",
      1,
      contratosDelAjeno.length,
    );

    // `pagado` es 0 y no null cuando el contrato no tiene pagos asignados. Es la
    // excepción deliberada que documenta la 024, y se mide para que nadie la
    // "arregle" a null creyendo que sigue la regla general.
    const sinPagos = contratosDeLaContadora.find(
      (f) => f.contratoId === CONTRATO_PROPIO,
    );
    igual(
      "un contrato sin pagos dice 0, no null: es una afirmación, no una ausencia",
      "0",
      String(sinPagos?.pagado),
    );

    // --- (d) `v_proveedores`, y la fuga que solo tiene esta vista ---
    const proveedoresContadora = await seleccionarDe(
      deContadora,
      vProveedoresInLectura,
    );
    const proveedoresAjeno = await seleccionarDe(
      deAjeno,
      vProveedoresInLectura,
    );
    const proveedoresSupervisor = await seleccionarDe(
      deSupervisor,
      vProveedoresInLectura,
    );

    afirmar(
      "🚨 v_proveedores: ninguna fila de la contadora es de otro proyecto",
      proveedoresContadora.every((f) => f.proyectoId === historico.id),
    );
    afirmar(
      "🚨 v_proveedores: ninguna fila que ve el otro inquilino es ajena",
      proveedoresAjeno.every((f) => f.proyectoId === PROYECTO_DE_LA_OTRA),
    );
    igual(
      "🚨 y el otro inquilino sí ve su proveedor: la frontera acota, no apaga",
      1,
      proveedoresAjeno.length,
    );

    // 🚨 ESTA ES LA ASERCIÓN QUE JUSTIFICA LA SECCIÓN.
    //
    // Las tres columnas `_proyecto` de `v_proveedores` son funciones de ventana.
    // Escribirlas `over ()` en vez de `over (partition by proyecto_id)` compila,
    // no revienta, y devuelve el mismo número de filas — pero cada renglón
    // pasaría a cargar el total de **todos los proyectos que el lector alcanza**.
    // Para un supervisor eso significa que el pie de reconciliación de Ahuehuetes
    // afirmaría $255,076,483.16 en vez de $254,076,484.16: una cifra que mezcla
    // dos proyectos, presentada como el total de uno.
    //
    // No se ve mal. Se ve grande — que es el mismo argumento por el que
    // `agregarEn()` no acepta `SQL` arbitrario.
    const deAhuehuetes = proveedoresSupervisor.filter(
      (f) => f.proyectoId === historico.id,
    );
    const delOtroProyecto = proveedoresSupervisor.filter(
      (f) => f.proyectoId === PROYECTO_AJENO,
    );

    afirmar(
      "el supervisor alcanza los dos proyectos (si no, lo de abajo no probaría nada)",
      deAhuehuetes.length > 0 && delOtroProyecto.length > 0,
    );
    afirmar(
      "🚨 la ventana particiona por proyecto: los renglones de Ahuehuetes cargan " +
        "SU total, no el de los dos proyectos juntos",
      deAhuehuetes.every(
        (f) => String(f.egresosProyecto) === String(deAhuehuetes[0]!.egresosProyecto),
      ) &&
        String(deAhuehuetes[0]!.egresosProyecto) !==
          String(delOtroProyecto[0]!.egresosProyecto),
    );

    // Y la reconciliación cierra dentro de cada proyecto por separado. Es la
    // propiedad que sostiene el pie de la pantalla: atribuido + sin beneficiario
    // = egresos, sin que la aplicación sume nada.
    for (const [nombre, filas] of [
      ["Ahuehuetes", deAhuehuetes],
      ["el proyecto ajeno", delOtroProyecto],
    ] as const) {
      const f = filas[0]!;
      igual(
        `🚨 la reconciliación de ${nombre} cierra sola: atribuido + sin beneficiario = egresos`,
        Number(f.egresosProyecto),
        Number(f.atribuidoProyecto) + Number(f.sinBeneficiarioProyecto),
      );
    }
  } finally {
    await limpiarContratos();
    await db.execute(
      sql`delete from canonico.terceros where id = ${TERCERO_OTRA}`,
    );
    await db.execute(
      sql`delete from canonico.partidas where id = ${PARTIDA_OTRA}`,
    );
  }

  // ---------------------------------------------------------------------------
  // 17. canonico.cerrar_version() cruzando organizaciones — deuda del 10-ago,
  //     requisito del task 010/022: es la única función que escribe en
  //     canonico sin pasar por lib/db/alcance.ts. Se retiró con prueba_rls.sql
  //     y nunca se portó — restituida aquí, task 022 Fase C, 2-sep-2026.
  //
  // 🚨 Verificado el mismo día, antes de escribir esto: bajo la conexión que
  // usa TODO el resto de este archivo (lib/db/index.ts, sin JWT), auth.uid()
  // es siempre null — el candado interno de cerrar_version() nunca podía
  // rechazar nada desde ahí, ni confirmarlo, por cómo NULL se propaga en
  // `not (...)`. Por eso esta sección abre su PROPIA transacción y fija
  // `request.jwt.claim.sub` con el shim de 000_shim_auth_pruebas.sql — es la
  // única forma de ejercer el candado de verdad, con un auth.uid() real. La
  // migración 026 le agregó a cerrar_version() el mismo escape hatch de
  // "conexión de sistema" que ya usa puede_ver_costos() desde la 008; el
  // candado real de la promoción vive en TypeScript (Server Action → alcance
  // → recién entonces la función SQL), no aquí — esta prueba mide el
  // candado interno como lo que es: defensa en profundidad para un JWT real,
  // no el mecanismo que protege la app hoy.
  // ---------------------------------------------------------------------------
  console.log("\n  17. cerrar_version() cruzando organizaciones");

  const CENTINELA_REVIERTE = "__prueba_cerrar_version_revertida__";

  async function comoUsuario(
    usuarioId: string,
    cuerpo: Parameters<typeof db.transaction>[0],
  ): Promise<void> {
    try {
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('request.jwt.claim.sub', ${usuarioId}, true)`,
        );
        await cuerpo(tx);
        throw new Error(CENTINELA_REVIERTE);
      });
    } catch (error) {
      if (error instanceof Error && error.message === CENTINELA_REVIERTE) return;
      throw error;
    }
  }

  const [gastoHistorico] = await db
    .select({ id: gastosInCanonico.id })
    .from(gastosInCanonico)
    .where(
      and(eq(gastosInCanonico.proyectoId, historico.id), isNull(gastosInCanonico.conocidoHasta)),
    )
    .limit(1);
  if (!gastoHistorico) throw new Error("El histórico no tiene ningún gasto vigente para probar.");

  // 🚨 Drizzle envuelve el error real de Postgres en `.cause` — el mismo
  // mecanismo, y el mismo bug que ya se encontró y corrigió en
  // `esViolacionDeHashDuplicado()` (app/actions/ingesta.ts, Fase B). Mirar
  // solo `error.message` aquí habría dado un falso "no se rechazó" contra
  // cualquier error, no solo el esperado.
  let rechazadaCruzandoOrg = false;
  await comoUsuario(AJENO, async (tx) => {
    try {
      await tx.execute(sql`select canonico.cerrar_version('gastos', ${gastoHistorico.id}::uuid)`);
    } catch (error) {
      const causa = error instanceof Error ? (error.cause as { message?: string } | undefined) : undefined;
      rechazadaCruzandoOrg = /No autorizado/.test(causa?.message ?? "");
    }
  });
  afirmar(
    "🚨 un admin de la otra organización NO puede cerrar la versión de un gasto de riberalta",
    rechazadaCruzandoOrg,
  );

  const [trasElAtaque] = await db
    .select({ conocidoHasta: gastosInCanonico.conocidoHasta })
    .from(gastosInCanonico)
    .where(eq(gastosInCanonico.id, gastoHistorico.id));
  afirmar(
    "🚨 y el gasto sigue vigente en la base — el rechazo no fue solo en la respuesta",
    trasElAtaque?.conocidoHasta === null,
  );

  let cerrraduraDeSupervisorOk = false;
  await comoUsuario(SUPERVISOR, async (tx) => {
    await tx.execute(sql`select canonico.cerrar_version('gastos', ${gastoHistorico.id}::uuid)`);
    const [fila] = await tx
      .select({ conocidoHasta: gastosInCanonico.conocidoHasta })
      .from(gastosInCanonico)
      .where(eq(gastosInCanonico.id, gastoHistorico.id));
    cerrraduraDeSupervisorOk = fila?.conocidoHasta !== null;
  });
  afirmar(
    "el supervisor (admin, mismo tenant) sí puede cerrar la versión — y se revierte al salir",
    cerrraduraDeSupervisorOk,
  );

  let cerrraduraDeContadoraOk = false;
  await comoUsuario(CONTADORA, async (tx) => {
    await tx.execute(sql`select canonico.cerrar_version('gastos', ${gastoHistorico.id}::uuid)`);
    const [fila] = await tx
      .select({ conocidoHasta: gastosInCanonico.conocidoHasta })
      .from(gastosInCanonico)
      .where(eq(gastosInCanonico.id, gastoHistorico.id));
    cerrraduraDeContadoraOk = fila?.conocidoHasta !== null;
  });
  afirmar(
    "la contadora (editor + proyecto_acceso al histórico) también puede — rama editor+membresía",
    cerrraduraDeContadoraOk,
  );

  const [vigenteFinal] = await db
    .select({ conocidoHasta: gastosInCanonico.conocidoHasta })
    .from(gastosInCanonico)
    .where(eq(gastosInCanonico.id, gastoHistorico.id));
  afirmar(
    "y tras las dos pruebas que SÍ cierran, el gasto sigue vigente — las dos transacciones revirtieron",
    vigenteFinal?.conocidoHasta === null,
  );

  // ---------------------------------------------------------------------------
  // 18. El roster de usuarios, acotado a mano — task 013 §2 Decisión 2,
  //     2-sep-2026. `canonico.usuarios` no es `TablaAcotable` (sin
  //     `proyecto_id`), así que `usuariosDeLaOrganizacion()` en
  //     `lib/queries/tenancy.ts` filtra por `organizacion_id` a mano, mismo
  //     patrón que `perfilDeCorrida()` en `lib/queries/ingesta.ts`. Sin ese
  //     filtro devolvería el roster completo de las dos organizaciones a
  //     cualquier alcance que la invoque — el mismo modo de falla silencioso
  //     que el resto de la frontera.
  // ---------------------------------------------------------------------------
  console.log("\n  18. El roster de usuarios, acotado a mano");

  // `deContadora` y `deAjeno` ya se resolvieron en la sección 1 — se
  // reutilizan, no se vuelven a pedir.
  const rosterRiberalta = await usuariosDeLaOrganizacion(deContadora);

  afirmar("el roster de riberalta no viene vacío", rosterRiberalta.length > 0);
  afirmar(
    "el roster de riberalta trae solo usuarios de riberalta",
    rosterRiberalta.every((u) => u.email.endsWith("@riberalta.mx")),
  );
  afirmar(
    "🚨 y NINGUNO de la otra organización",
    !rosterRiberalta.some((u) => u.email.endsWith("@otradesarrolladora.mx")),
  );

  const rosterOtra = await usuariosDeLaOrganizacion(deAjeno);

  afirmar("el roster de la otra organización no viene vacío", rosterOtra.length > 0);
  afirmar(
    "el roster de la otra organización trae solo sus propios usuarios",
    rosterOtra.every((u) => u.email.endsWith("@otradesarrolladora.mx")),
  );
  afirmar(
    "🚨 y NINGUNO de riberalta",
    !rosterOtra.some((u) => u.email.endsWith("@riberalta.mx")),
  );

  // ---------------------------------------------------------------------------
  // 19. El kill switch de `organizaciones.activo` — task 013 §2 Decisión 2,
  //     hallazgo nuevo de esa revisión: la columna existe desde la 002 pero
  //     no la comprobaba nadie, ni bajo RLS (`org_actual()` tampoco la
  //     miraba) ni en el modelo de TypeScript hasta esta pieza. Se prueba
  //     contra `ORG_AJENA` y no contra la de Riberalta a propósito: revertir
  //     un `update` mal ejecutado a medio archivo no debe poder dejar sin
  //     alcance a los usuarios que el resto de las secciones necesita.
  // ---------------------------------------------------------------------------
  console.log("\n  19. El kill switch de organizaciones.activo");

  const ajenoAntes = await alcanceDeUsuarioId(AJENO);
  afirmar("antes de desactivar, Ajeno sí resuelve alcance", ajenoAntes !== null);

  await db.execute(
    sql`update canonico.organizaciones set activo = false where id = ${ORG_AJENA}`,
  );

  try {
    const ajenoDesactivado = await alcanceDeUsuarioId(AJENO);
    afirmar(
      "🚨 con la organización desactivada, Ajeno ya NO resuelve alcance",
      ajenoDesactivado === null,
    );
  } finally {
    // En un `finally`: si la aserción de arriba reventara, la organización no
    // debe quedar desactivada para el resto de un rerun o de otra sección.
    await db.execute(
      sql`update canonico.organizaciones set activo = true where id = ${ORG_AJENA}`,
    );
  }

  const ajenoReactivado = await alcanceDeUsuarioId(AJENO);
  afirmar(
    "y al reactivar la organización, Ajeno vuelve a resolver alcance",
    ajenoReactivado !== null,
  );

  // ---------------------------------------------------------------------------
  // 20. Las vistas del task 033 (migración 034) — v_resumen_proyecto y
  //     v_flujo_mensual_acumulado, ninguna cubierta hasta ahora. Mismo patrón
  //     que la sección 15.
  // ---------------------------------------------------------------------------
  console.log("\n  20. Resumen del proyecto (task 033)");

  for (const [nombre, vista] of [
    ["v_resumen_proyecto", vResumenProyectoInLectura],
    ["v_flujo_mensual_acumulado", vFlujoMensualAcumuladoInLectura],
  ] as const) {
    const delSupervisor = await seleccionarDe(deSupervisor, vista);
    const deLaContadora = await seleccionarDe(deContadora, vista);
    const delOtroInquilino = await seleccionarDe(deAjeno, vista);

    afirmar(
      `${nombre}: el supervisor ve filas (si no, lo de abajo no probaría nada)`,
      delSupervisor.length > 0,
    );
    afirmar(
      `🚨 ${nombre}: ninguna fila de la contadora es del proyecto que no alcanza`,
      deLaContadora.every((f) => f.proyectoId !== PROYECTO_AJENO),
    );
    // ⚠️ Sin exigir que vea alguna — igual que la sección 15 con
    // v_cobranza_mensual. `v_flujo_mensual_acumulado` da 0 filas para el otro
    // inquilino: su única unidad no tiene pago ni gasto, así que no hay mes que
    // acumular. La contraprueba de abajo es la que demuestra que no es un
    // falso verde por vacío.
    afirmar(
      `🚨 ${nombre}: ninguna fila que ve el otro inquilino es ajena`,
      delOtroInquilino.every((f) => f.proyectoId === PROYECTO_DE_LA_OTRA),
    );
    afirmar(
      `🚨 ${nombre}: y el supervisor no ve ni una de la otra organización`,
      delSupervisor.every((f) => f.proyectoId !== PROYECTO_DE_LA_OTRA),
    );
    igual(
      `🚨 ${nombre}: un alcance vacío no ve nada`,
      0,
      await contarEn(deSinProyectosConAccesoCruzado!, vista),
    );
    igual(
      `${nombre}: y pedir el proyecto ajeno por id no lo abre`,
      0,
      (await seleccionarDe(deContadora, vista, eq(vista.proyectoId, PROYECTO_AJENO)))
        .length,
    );
  }

  // 🚨 La contraprueba de que lo de arriba no pasa por vacío en
  // `v_resumen_proyecto`: a diferencia del flujo acumulado, el otro inquilino
  // SÍ tiene una unidad de venta (aunque sin pago), así que produce su propia
  // fila de resumen.
  const resumenPropio = await seleccionarDe(deAjeno, vResumenProyectoInLectura);
  igual(
    "🚨 v_resumen_proyecto: el otro inquilino sí ve el SUYO — la frontera acota, no apaga",
    1,
    resumenPropio.length,
  );
  afirmar(
    "y ese único renglón es el suyo, no uno prestado",
    resumenPropio[0]?.proyectoId === PROYECTO_DE_LA_OTRA,
  );

  // ---------------------------------------------------------------------------
  // 21. Documentos libres (task 062, migración 047)
  //
  // Tabla nueva (`ingesta.documento_texto`: el texto de un contrato, con
  // nombres de compradores) y tres lecturas nuevas. Se siembra un documento
  // con su texto en el proyecto histórico y otro en el del otro inquilino.
  // ---------------------------------------------------------------------------
  console.log("\n  21. Documentos libres (task 062)");

  const LIBRE_PROPIO = "0062aaaa-0000-4000-8000-000000000001";
  const LIBRE_AJENO = "0062aaaa-0000-4000-8000-000000000002";
  for (const [docId, orgSlugOId, proyId] of [
    [LIBRE_PROPIO, "riberalta", historico.id],
    [LIBRE_AJENO, ORG_AJENA, PROYECTO_DE_LA_OTRA],
  ] as const) {
    await db.execute(sql`
      insert into ingesta.documentos
        (id, organizacion_id, proyecto_id, tipo, nombre_archivo, ruta_storage, bytes, metadata)
      select ${docId}::uuid, o.id, ${proyId}::uuid, 'pdf_contrato', 'contrato-de-prueba.pdf',
             ${proyId} || '/proyecto/' || ${docId} || '.pdf', 1234,
             '{"origen":"documento_libre","tipo_elegido":"venta"}'::jsonb
        from canonico.organizaciones o
       where o.slug = ${orgSlugOId} or o.id::text = ${orgSlugOId}
      on conflict (id) do nothing
    `);
    await db.execute(sql`
      insert into ingesta.documento_texto (organizacion_id, proyecto_id, documento_id, pagina, texto, metodo)
      select d.organizacion_id, d.proyecto_id, d.id, 1, 'Texto de ' || ${docId}, 'ocr_modelo'
        from ingesta.documentos d where d.id = ${docId}::uuid
      on conflict (documento_id, pagina) do nothing
    `);
  }

  igual(
    "el supervisor lee el texto del documento de su proyecto",
    1,
    (await textoDeDocumento(deSupervisor, historico.id, LIBRE_PROPIO)).length,
  );
  igual(
    "🚨 documento_texto: el texto ajeno no se lee ni pidiéndolo por id con su proyecto",
    0,
    (await textoDeDocumento(deSupervisor, PROYECTO_DE_LA_OTRA, LIBRE_AJENO)).length,
  );
  igual(
    "🚨 documento_texto: ni cruzando proyecto e id",
    0,
    (await textoDeDocumento(deSupervisor, historico.id, LIBRE_AJENO)).length +
      (await textoDeDocumento(deSupervisor, PROYECTO_DE_LA_OTRA, LIBRE_PROPIO)).length,
  );
  igual(
    "🚨 documento_texto: el otro inquilino lee el SUYO y no el nuestro",
    [1, 0],
    [
      (await textoDeDocumento(deAjeno, PROYECTO_DE_LA_OTRA, LIBRE_AJENO)).length,
      (await textoDeDocumento(deAjeno, historico.id, LIBRE_PROPIO)).length,
    ],
  );
  igual(
    "🚨 documento_texto: un alcance vacío no lee nada",
    0,
    (await textoDeDocumento(deSinProyectosConAccesoCruzado!, historico.id, LIBRE_PROPIO)).length,
  );
  igual(
    "🚨 documento_texto por la puerta, sin filtro propio: el supervisor no ve ni una fila de la otra organización",
    0,
    (await seleccionarEn(deSupervisor, documentoTextoInIngesta)).filter((f) => f.proyectoId === PROYECTO_DE_LA_OTRA).length,
  );
  afirmar(
    "documentoLibre: el propio sí, el ajeno no",
    (await documentoLibre(deSupervisor, historico.id, LIBRE_PROPIO)) !== null &&
      (await documentoLibre(deSupervisor, PROYECTO_DE_LA_OTRA, LIBRE_AJENO)) === null,
  );
  afirmar(
    "documentoLibre: un documento de licencia (060) no es documento libre",
    (await documentoLibre(deSupervisor, historico.id, DOC_PROYECTO_PROPIO)) === null,
  );
  const contextoPropio = await contextoDeInterpretacion(deSupervisor, historico.id, LIBRE_PROPIO);
  const unidadesDelHistorico = await seleccionarEn(
    deSupervisor,
    unidadesVentaInCanonico,
    eq(unidadesVentaInCanonico.proyectoId, historico.id),
  );
  igual(
    "🚨 contexto: solo las unidades del proyecto pedido",
    unidadesDelHistorico.map((u) => u.id).sort(),
    contextoPropio.unidades.map((u) => u.id).sort(),
  );
  igual(
    "🚨 contexto del proyecto ajeno pedido por quien no lo alcanza: vacío",
    [0, 0],
    await contextoDeInterpretacion(deSupervisor, PROYECTO_DE_LA_OTRA, LIBRE_AJENO).then((c) => [
      c.unidades.length,
      c.contratos.length,
    ]),
  );

  // ---------------------------------------------------------------------------
  // 22. Fachada comercial (task 066 Fase 4, migración 051)
  //
  // Tabla nueva (`canonico.fachadas`, la geometría) y vista nueva
  // (`lectura.v_fachada_unidades`, con cliente y cobranza por unidad). Se
  // siembra una fachada en el proyecto histórico y otra en el del otro
  // inquilino, cada una con una clave de fachada propia.
  // ---------------------------------------------------------------------------
  console.log("\n  22. Fachada comercial (task 066)");

  const geometriaDe = (cuerpo: string, clave: string) =>
    JSON.stringify({
      version: 1,
      niveles: [{ nivel: 0 }, { nivel: 1 }],
      cuerpos: [{ id: cuerpo, nombre: `Cuerpo ${cuerpo}` }],
      unidades: { [clave]: { cuerpo, nivel: 1 } },
    });
  const FACHADAS_SEMBRADAS = [
    "0066aaaa-0000-4000-8000-000000000001",
    "0066aaaa-0000-4000-8000-000000000002",
    "0066aaaa-0000-4000-8000-000000000003",
  ];
  const unidadOtra = await db.execute(sql`
    select id from canonico.unidades_venta where proyecto_id = ${PROYECTO_DE_LA_OTRA}::uuid and etiqueta = 'OTRA-1'
  `);
  const unidadOtraId = (unidadOtra as unknown as { id: string }[])[0]!.id;
  // Limpieza en `finally`: solo los ids sembrados aquí, aunque una aserción lance.
  try {
    await db.execute(sql`
      insert into canonico.fachadas (id, organizacion_id, proyecto_id, geometria, version, fuente_ref)
      select '0066aaaa-0000-4000-8000-000000000001'::uuid, p.organizacion_id, p.id, ${geometriaDe("X", "CLAVE-PROPIA")}::jsonb, 1, '{"archivo":"sintetico-propio.json"}'::jsonb
        from canonico.proyectos p where p.id = ${historico.id}::uuid
      on conflict do nothing
    `);
    await db.execute(sql`
      insert into canonico.fachadas (id, organizacion_id, proyecto_id, geometria, version, fuente_ref)
      select '0066aaaa-0000-4000-8000-000000000002'::uuid, p.organizacion_id, p.id, ${geometriaDe("Y", "CLAVE-AJENA")}::jsonb, 1, '{"archivo":"sintetico-ajeno.json"}'::jsonb
        from canonico.proyectos p where p.id = ${PROYECTO_DE_LA_OTRA}::uuid
      on conflict do nothing
    `);
    // Y una en el OTRO proyecto de la misma organización, que la contadora no alcanza:
    // sin ella, "no ve la del otro proyecto" pasaría porque no hay nada que ver.
    await db.execute(sql`
      insert into canonico.fachadas (id, organizacion_id, proyecto_id, geometria, version, fuente_ref)
      select '0066aaaa-0000-4000-8000-000000000003'::uuid, p.organizacion_id, p.id, ${geometriaDe("Z", "CLAVE-VECINA")}::jsonb, 1, '{"archivo":"sintetico-vecino.json"}'::jsonb
        from canonico.proyectos p where p.id = ${PROYECTO_AJENO}::uuid
      on conflict do nothing
    `);
    await db.execute(sql`
      update canonico.unidades_venta set fachada_clave = 'CLAVE-AJENA'
       where id = ${unidadOtraId}::uuid
    `);

    const fachadaPropia = await fachadaDelProyecto(deSupervisor, historico.id);
    afirmar(
      "el supervisor lee la fachada de su proyecto, validada",
      fachadaPropia !== null && "CLAVE-PROPIA" in fachadaPropia.geometria.unidades,
    );
    igual(
      "🚨 fachada: pedir por id el proyecto ajeno devuelve null",
      null,
      await fachadaDelProyecto(deSupervisor, PROYECTO_DE_LA_OTRA),
    );
    igual(
      "🚨 fachada: el otro inquilino lee la SUYA y no la nuestra",
      [true, null],
      [
        (await fachadaDelProyecto(deAjeno, PROYECTO_DE_LA_OTRA)) !== null,
        await fachadaDelProyecto(deAjeno, historico.id),
      ],
    );
    igual(
      "🚨 fachada: la contadora (solo el proyecto histórico) no ve la del otro proyecto de su organización, que sí existe",
      [true, null],
      [
        (await fachadaDelProyecto(deContadora, historico.id)) !== null,
        await fachadaDelProyecto(deContadora, PROYECTO_AJENO),
      ],
    );
    afirmar(
      "(control) el supervisor sí lee la fachada del otro proyecto de su organización",
      (await fachadaDelProyecto(deSupervisor, PROYECTO_AJENO)) !== null,
    );
    igual(
      "🚨 fachada: un alcance vacío no lee nada",
      null,
      await fachadaDelProyecto(deSinProyectosConAccesoCruzado!, historico.id),
    );
    igual(
      "🚨 fachadas por la puerta, sin filtro propio: el supervisor no ve ni una fila de la otra organización",
      0,
      (await seleccionarEn(deSupervisor, fachadasInCanonico)).filter((f) => f.proyectoId === PROYECTO_DE_LA_OTRA).length,
    );
    igual(
      "🚨 fachadas por la puerta: el otro inquilino solo ve la suya",
      [PROYECTO_DE_LA_OTRA],
      (await seleccionarEn(deAjeno, fachadasInCanonico)).map((f) => f.proyectoId),
    );

    const unidadesPropias = await unidadesDeFachada(deSupervisor, historico.id);
    igual(
      "v_fachada_unidades: el supervisor ve todas las unidades de venta de su proyecto",
      (
        await seleccionarEn(
          deSupervisor,
          unidadesVentaInCanonico,
          eq(unidadesVentaInCanonico.proyectoId, historico.id),
        )
      ).length,
      unidadesPropias.length,
    );
    afirmar(
      "v_fachada_unidades: trae al menos una unidad y todas del proyecto pedido",
      unidadesPropias.length > 0 && unidadesPropias.every((f) => f.proyectoId === historico.id),
    );
    igual(
      "🚨 v_fachada_unidades: pedir por id el proyecto ajeno no devuelve filas",
      0,
      (await unidadesDeFachada(deSupervisor, PROYECTO_DE_LA_OTRA)).length,
    );
    igual(
      "🚨 v_fachada_unidades: ni la contadora ve las del otro proyecto de su organización",
      0,
      (await unidadesDeFachada(deContadora, PROYECTO_AJENO)).length,
    );
    igual(
      "🚨 v_fachada_unidades: el otro inquilino lee las suyas (con su fachada_clave) y no las nuestras",
      [["CLAVE-AJENA"], 0],
      [
        (await unidadesDeFachada(deAjeno, PROYECTO_DE_LA_OTRA)).map((f) => f.clave),
        (await unidadesDeFachada(deAjeno, historico.id)).length,
      ],
    );
    igual(
      "🚨 v_fachada_unidades: un alcance vacío no lee nada",
      0,
      (await unidadesDeFachada(deSinProyectosConAccesoCruzado!, historico.id)).length,
    );
    igual(
      "🚨 v_fachada_unidades por la puerta, sin filtro propio: el supervisor no ve ni una fila de la otra organización",
      0,
      (await seleccionarDe(deSupervisor, vFachadaUnidadesInLectura)).filter((f) => f.proyectoId === PROYECTO_DE_LA_OTRA).length,
    );
    igual(
      "🚨 v_fachada_unidades por la puerta: el otro inquilino no ve ni una fila del proyecto histórico",
      0,
      (await seleccionarDe(deAjeno, vFachadaUnidadesInLectura)).filter((f) => f.proyectoId === historico.id).length,
    );
    igual(
      "🚨 v_fachada_unidades por la puerta: la contadora solo ve su proyecto",
      [historico.id],
      [...new Set((await seleccionarDe(deContadora, vFachadaUnidadesInLectura)).map((f) => f.proyectoId))],
    );
    const cruzada = await fachadaConUnidades(deAjeno, PROYECTO_DE_LA_OTRA);
    igual(
      "fachadaConUnidades: la clave explícita casa con el lugar y el cruce queda vacío",
      [["CLAVE-AJENA"], [], []],
      [
        cruzada?.unidades.filter((u) => u.lugar !== null).map((u) => u.clave) ?? null,
        cruzada?.cruce.sin_lugar ?? null,
        cruzada?.cruce.sin_unidad ?? null,
      ],
    );
    igual(
      "🚨 fachadaConUnidades: el proyecto ajeno no se entrega",
      null,
      await fachadaConUnidades(deSupervisor, PROYECTO_DE_LA_OTRA),
    );
    igual(
      "🚨 fachadaConUnidadesYEstado: el proyecto ajeno se ve como sin fachada (no revela que existe)",
      { estado: "sin_fachada" },
      await fachadaConUnidadesYEstado(deSupervisor, PROYECTO_DE_LA_OTRA),
    );
    // La pestaña "Fachada" del menú (task 066 Fase 5): qué proyectos del alcance tienen geometría.
    igual(
      "🚨 proyectosConFachada: la contadora solo ve su proyecto (no el vecino de su organización ni el ajeno)",
      [historico.id],
      [...(await proyectosConFachada(deContadora))],
    );
    igual(
      "🚨 proyectosConFachada: el otro inquilino solo ve el suyo",
      [PROYECTO_DE_LA_OTRA],
      [...(await proyectosConFachada(deAjeno))],
    );
    igual(
      "🚨 proyectosConFachada: un alcance vacío no ve ninguno, y la consulta no lanza (el supervisor, en cambio, ve al menos uno)",
      [0, true],
      [
        (await proyectosConFachada(deSinProyectosConAccesoCruzado!)).size,
        (await proyectosConFachada(deSupervisor)).size >= 1,
      ],
    );

    // Integración (task 066 Fase 7): enlace de la ficha, miniatura y herramienta del asistente.
    const [unidadSinLugar] = await unidadesDeFachada(deSupervisor, historico.id);
    // Que la unidad exista: sin ella la aserción de abajo pasaría por vacío.
    afirmar("hay una unidad del proyecto histórico para probar 'sin lugar en la fachada'", !!unidadSinLugar?.unidadVentaId);
    // Una unidad del OTRO proyecto de la misma organización (fuera del alcance de la contadora), con clave en su fachada.
    // Primero se limpia un sobrante de una corrida que murió antes del finally, y se elige
    // siempre la misma fila (order by id): así una corrida repetida no choca con el trigger de la 051.
    await db.execute(sql`update canonico.unidades_venta set fachada_clave = null where proyecto_id = ${PROYECTO_AJENO}::uuid and fachada_clave = 'CLAVE-VECINA'`);
    const unidadVecina = await db.execute(sql`
      select id from canonico.unidades_venta where proyecto_id = ${PROYECTO_AJENO}::uuid order by id limit 1
    `);
    const unidadVecinaId = (unidadVecina as unknown as { id: string }[])[0]?.id;
    afirmar("hay una unidad en el proyecto vecino (misma organización) para probar el alcance por proyecto", !!unidadVecinaId);
    await db.execute(sql`update canonico.unidades_venta set fachada_clave = 'CLAVE-VECINA' where id = ${unidadVecinaId!}::uuid`);
    igual(
      "claveEnFachadaDeUnidad: la unidad con lugar en la geometría da su clave",
      "CLAVE-AJENA",
      await claveEnFachadaDeUnidad(deAjeno, PROYECTO_DE_LA_OTRA, unidadOtraId),
    );
    igual(
      "🚨 claveEnFachadaDeUnidad: la unidad del otro inquilino no se ve desde nuestro alcance (ni con su proyecto ni con el nuestro)",
      [null, null],
      [
        await claveEnFachadaDeUnidad(deSupervisor, PROYECTO_DE_LA_OTRA, unidadOtraId),
        await claveEnFachadaDeUnidad(deSupervisor, historico.id, unidadOtraId),
      ],
    );
    igual(
      "claveEnFachadaDeUnidad: una unidad del proyecto con fachada pero sin lugar en ella da null (no hay enlace)",
      null,
      await claveEnFachadaDeUnidad(deSupervisor, historico.id, unidadSinLugar!.unidadVentaId!),
    );
    igual(
      "fachadaParaMiniatura: el otro inquilino lee la suya; 🚨 la nuestra desde fuera, y la del proyecto ajeno desde nuestro alcance, no",
      [true, false, false],
      [
        (await fachadaParaMiniatura(deAjeno, PROYECTO_DE_LA_OTRA)) !== null,
        (await fachadaParaMiniatura(deAjeno, historico.id)) !== null,
        (await fachadaParaMiniatura(deSupervisor, PROYECTO_DE_LA_OTRA)) !== null,
      ],
    );

    igual(
      "🚨 proyecto de MI organización fuera de MI alcance (contadora, PROYECTO_AJENO): ni el enlace, ni la miniatura, ni la herramienta lo entregan; el supervisor sí",
      [null, false, false, "CLAVE-VECINA", true],
      [
        await claveEnFachadaDeUnidad(deContadora, PROYECTO_AJENO, unidadVecinaId!),
        (await fachadaParaMiniatura(deContadora, PROYECTO_AJENO)) !== null,
        ((await catalogoDeHerramientas(deContadora, PROYECTO_AJENO).find((h) => h.definicion.name === "ubicacion_de_unidad")!.ejecutar({ clave: "CLAVE-VECINA" })) as { encontrada: boolean }).encontrada,
        await claveEnFachadaDeUnidad(deSupervisor, PROYECTO_AJENO, unidadVecinaId!),
        (await fachadaParaMiniatura(deSupervisor, PROYECTO_AJENO)) !== null,
      ],
    );
    igual(
      "🚨 mi proyecto con la clave / el id de una unidad de otro proyecto: no encontrada y sin enlace",
      [null, false],
      [
        await claveEnFachadaDeUnidad(deSupervisor, historico.id, unidadVecinaId!),
        ((await catalogoDeHerramientas(deSupervisor, historico.id).find((h) => h.definicion.name === "ubicacion_de_unidad")!.ejecutar({ clave: "CLAVE-VECINA" })) as { encontrada: boolean }).encontrada,
      ],
    );
    afirmar(
      "ubicacion_de_unidad: 'no encontrada' no devuelve nada de lo que mandó el modelo",
      !JSON.stringify(await catalogoDeHerramientas(deSupervisor, historico.id).find((h) => h.definicion.name === "ubicacion_de_unidad")!.ejecutar({ clave: "4850000" })).includes("4850000"),
    );

    const herramientaDe = (alcance: typeof deSupervisor, proyectoId: string) =>
      catalogoDeHerramientas(alcance, proyectoId).find((h) => h.definicion.name === "ubicacion_de_unidad")!;
    const propia = (await herramientaDe(deSupervisor, historico.id).ejecutar({ clave: " clave-propia " })) as Record<string, unknown>;
    afirmar(
      "ubicacion_de_unidad: la unidad de mi proyecto se ubica (cuerpo, nivel, fuente) y no trae cifras de dinero",
      propia.encontrada === true &&
        (propia.cuerpo as { id: string }).id === "X" &&
        propia.nivel === 1 &&
        propia.fuente === "geometría de fachada del proyecto" &&
        !/precio|estatus|cobrado|por_cobrar/.test(Object.keys(propia).join()),
    );
    igual(
      "🚨 ubicacion_de_unidad: un proyecto fuera de alcance da 'no encontrada' (igual que una clave que no existe)",
      [false, false, false],
      [
        ((await herramientaDe(deSupervisor, PROYECTO_DE_LA_OTRA).ejecutar({ clave: "CLAVE-AJENA" })) as { encontrada: boolean }).encontrada,
        ((await herramientaDe(deAjeno, historico.id).ejecutar({ clave: "CLAVE-PROPIA" })) as { encontrada: boolean }).encontrada,
        ((await herramientaDe(deSupervisor, historico.id).ejecutar({ clave: "NO-EXISTE" })) as { encontrada: boolean }).encontrada,
      ],
    );
    igual(
      "🚨 ubicacion_de_unidad: sin clave (o con una que no es texto) no toca la base y avisa",
      [false, false, false],
      [
        ((await herramientaDe(deSupervisor, historico.id).ejecutar({})) as { encontrada: boolean }).encontrada,
        ((await herramientaDe(deSupervisor, historico.id).ejecutar({ clave: 5 })) as { encontrada: boolean }).encontrada,
        ((await herramientaDe(deSupervisor, historico.id).ejecutar(undefined)) as { encontrada: boolean }).encontrada,
      ],
    );
  } finally {
    await db.execute(sql`delete from canonico.fachadas where id in (${sql.join(FACHADAS_SEMBRADAS.map((x) => sql`${x}::uuid`), sql`, `)})`);
    await db.execute(sql`update canonico.unidades_venta set fachada_clave = null where id = ${unidadOtraId}::uuid`);
    await db.execute(sql`update canonico.unidades_venta set fachada_clave = null where proyecto_id = ${PROYECTO_AJENO}::uuid and fachada_clave = 'CLAVE-VECINA'`);
  }


  console.log(
    fallas === 0
      ? "\n  Todas las pruebas de alcance pasan. La frontera aísla.\n"
      : `\n  ${fallas} falla(s). LA FRONTERA NO AÍSLA.\n`,
  );

  if (fallas > 0) process.exitCode = 1;
}

await main();
process.exit(process.exitCode ?? 0);
