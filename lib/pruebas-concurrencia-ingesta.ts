/**
 * Prueba del candado de concurrencia real de `procesarCorrida()` — task 022
 * Fase B, cierra el hallazgo HIGH del code review de Fase A.
 *
 *   Desarrollo/plataforma/db/desechable.sh   # levanta, aplica la serie y monta
 *   npm run pruebas:concurrencia-ingesta
 *   Desarrollo/plataforma/db/desechable.sh --tirar   # SIEMPRE
 *
 * Necesita el montaje de `db/pruebas/montaje_aislamiento.sql` (usuarios y el
 * proyecto de la organización `riberalta`) y el perfil sembrado por
 * `npm run ingesta:sembrar-perfil` — o, más simple, lo que deja
 * `db/aplicar.sh --con-shim --cargar --probar` de una corrida reciente del
 * pipeline de la Fase A del task 022.
 *
 * ---------------------------------------------------------------------------
 * Qué mide, y qué NO necesita para medirlo
 * ---------------------------------------------------------------------------
 * `reclamarCorrida()` (dentro de `procesarCorrida()`) es un `UPDATE ... WHERE
 * ... RETURNING` — la propiedad que importa es que Postgres serializa dos
 * `UPDATE` concurrentes sobre la MISMA fila, así que de dos invocaciones que
 * compitan, la que llega después de que la primera ya comprometió su cambio
 * no encuentra fila que actualizar. Esa propiedad no depende de Storage: se
 * puede medir corriendo `procesarCorrida()` de verdad, dos veces a la vez,
 * sobre la misma corrida, y viendo que exactamente una gana la carrera. La
 * que gana sí va a fallar más adelante, al intentar descargar de Storage
 * —esta prueba no monta un archivo real—, y **eso está bien**: lo que se
 * mide es el candado, no el resto del pipeline, que ya prueban
 * `pruebas-firma-layout.ts`, `pruebas-mapeo-modelo-financiero-ai.ts` y
 * `pruebas-cifras-control.ts`.
 *
 * Por eso las variables de Supabase se fijan a un destino que nadie escucha
 * ANTES de importar nada: la descarga falla rápido y local — `ECONNREFUSED`
 * en localhost—, nunca sale a la red ni toca el Storage real del proyecto.
 */

import { and, eq } from "drizzle-orm";

const URL_POR_OMISION = "postgres://postgres:desechable@localhost:55432/riberalta";
const url = process.env.DATABASE_URL ?? URL_POR_OMISION;

if (/supabase\.(co|com|net)|pooler\.supabase/i.test(url)) {
  console.error(
    "\n  🛑 DATABASE_URL apunta a una instancia gestionada de Supabase.\n" +
      "     Esta prueba crea documentos y corridas de mentira: solo va contra\n" +
      "     una base desechable.\n",
  );
  process.exit(1);
}
process.env.DATABASE_URL = url;

// Nunca a la red real, y nunca antes de que esto se fije: `crearClienteServicio()`
// arma el cliente con estas dos variables, y la descarga de Storage es lo único
// de `procesarCorrida()` que esta prueba deja fallar a propósito.
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:1";
process.env.SUPABASE_SERVICE_ROLE_KEY = "prueba-no-es-una-llave-real";

const { db } = await import("./db/index.ts");
const { alcanceDeUsuarioId, actualizarEn, insertarEn } = await import("./db/alcance.ts");
const { corridasInIngesta, documentosInIngesta, proyectosInCanonico } = await import(
  "./db/schema.ts"
);
const { procesarCorrida } = await import("./ingesta/extractor.ts");

let fallas = 0;

function afirmar(descripcion: string, condicion: boolean, detalle = ""): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
  if (detalle) console.log(`      ${detalle}`);
}

console.log("\nCandado de concurrencia de procesarCorrida() — task 022 Fase B\n");

// La contadora del montaje: alcanza el proyecto histórico de `riberalta`
// (san_jeronimo, desde que el task 022 lo cargó como carga.sql de prueba).
const CONTADORA_ID = "22222222-2222-2222-2222-222222222222";

const alcanceResuelto = await alcanceDeUsuarioId(CONTADORA_ID);
if (!alcanceResuelto || alcanceResuelto.proyectoIds.length === 0) {
  console.error(
    "\n  No se pudo resolver el alcance de la contadora del montaje. ¿Corriste\n" +
      "  db/aplicar.sh --con-shim --cargar --probar contra esta base?\n",
  );
  process.exit(1);
}
// Reasignado a una constante sin `null`: las funciones de abajo la capturan
// por closure, y TypeScript no propaga el `if` de arriba dentro de ellas.
const alcance = alcanceResuelto;
const proyectoId = alcance.proyectoIds[0]!;

const [proyecto] = await db
  .select({ nombre: proyectosInCanonico.nombre })
  .from(proyectosInCanonico)
  .where(eq(proyectosInCanonico.id, proyectoId));
console.log(`  Proyecto de prueba: ${proyecto?.nombre ?? proyectoId}\n`);

/** Documento + corrida de mentira, sin archivo real detrás. */
async function sembrarCorrida(estado: "pendiente" | "promovida"): Promise<string> {
  const documentoId = crypto.randomUUID();
  await insertarEn(alcance, documentosInIngesta, proyectoId, {
    id: documentoId,
    tipo: "excel",
    nombreArchivo: "prueba-concurrencia.xlsx",
    rutaStorage: `${proyectoId}/${documentoId}.xlsx`,
    hashSha256: crypto.randomUUID().replaceAll("-", ""),
    bytes: 100,
    subidoPor: CONTADORA_ID,
    modulo: "gastos",
    metadata: { origen: "prueba" },
  });

  const corridaId = crypto.randomUUID();
  await insertarEn(alcance, corridasInIngesta, proyectoId, {
    id: corridaId,
    documentoId,
    estado,
  });

  return corridaId;
}

async function limpiar(corridaId: string): Promise<void> {
  const [corrida] = await db
    .select({ documentoId: corridasInIngesta.documentoId })
    .from(corridasInIngesta)
    .where(eq(corridasInIngesta.id, corridaId));

  // Sin `eliminarEn()` — brecha conocida, documentada en
  // `lib/ingesta/extractor.ts`. Aquí es limpieza de una prueba contra la
  // desechable, no una escritura de producto.
  await db.delete(corridasInIngesta).where(eq(corridasInIngesta.id, corridaId));
  if (corrida?.documentoId) {
    await db.delete(documentosInIngesta).where(eq(documentosInIngesta.id, corrida.documentoId));
  }
}

// ---------------------------------------------------------------------------
console.log("  1. Dos invocaciones concurrentes sobre la misma corrida pendiente");
// ---------------------------------------------------------------------------
{
  const corridaId = await sembrarCorrida("pendiente");

  const [a, b] = await Promise.all([procesarCorrida(corridaId), procesarCorrida(corridaId)]);

  const rechazadas = [a, b].filter(
    (r) => !r.ok && r.motivo.includes("no se pudo tomar"),
  );
  const reclamada = [a, b].filter((r) => !(!r.ok && r.motivo.includes("no se pudo tomar")));

  afirmar(
    "🚨 exactamente una invocación pierde la carrera y se retira sin tocar nada",
    rechazadas.length === 1,
    `resultados: ${JSON.stringify([a, b])}`,
  );
  afirmar(
    "🚨 y la otra sí alcanzó a reclamarla (avanzó más allá del candado)",
    reclamada.length === 1,
  );

  const [corridaFinal] = await db
    .select({
      estado: corridasInIngesta.estado,
      intentos: corridasInIngesta.intentos,
      ultimoIntentoEn: corridasInIngesta.ultimoIntentoEn,
    })
    .from(corridasInIngesta)
    .where(eq(corridasInIngesta.id, corridaId));

  afirmar(
    "🚨 intentos quedó en 1, no en 2 — solo la ganadora escribió el claim",
    corridaFinal?.intentos === 1,
    `intentos = ${corridaFinal?.intentos}`,
  );
  afirmar(
    "ultimo_intento_en quedó fresco (la ganadora lo escribió)",
    corridaFinal?.ultimoIntentoEn !== null,
  );
  afirmar(
    "la corrida terminó en error (Storage no existe en esta prueba) y no colgada en extrayendo",
    corridaFinal?.estado === "error",
    `estado = ${corridaFinal?.estado}`,
  );

  await limpiar(corridaId);
}

// ---------------------------------------------------------------------------
console.log("\n  2. Una corrida en estado terminal no se puede reclamar");
// ---------------------------------------------------------------------------
{
  const corridaId = await sembrarCorrida("promovida");

  const resultado = await procesarCorrida(corridaId);

  afirmar(
    "procesarCorrida() sobre una corrida 'promovida' no la reprocesa",
    !resultado.ok && resultado.motivo.includes("no se pudo tomar"),
    JSON.stringify(resultado),
  );

  const [corridaFinal] = await db
    .select({ estado: corridasInIngesta.estado, intentos: corridasInIngesta.intentos })
    .from(corridasInIngesta)
    .where(eq(corridasInIngesta.id, corridaId));

  afirmar(
    "y su estado/intentos no se movieron",
    corridaFinal?.estado === "promovida" && corridaFinal?.intentos === 0,
    `estado = ${corridaFinal?.estado}, intentos = ${corridaFinal?.intentos}`,
  );

  await limpiar(corridaId);
}

// ---------------------------------------------------------------------------
console.log("\n  3. Una corrida atorada más allá del umbral vuelve a ser reclamable");
// ---------------------------------------------------------------------------
{
  const { MINUTOS_DE_TIMEOUT_BARRIDO } = await import("./ingesta/config.ts");
  const corridaId = await sembrarCorrida("pendiente");

  // Simula lo que deja un intento previo que murió a medias: extrayendo, con
  // ultimo_intento_en viejo. Directo por SQL porque `actualizarEn()` no deja
  // fijar el pasado — y aquí es exactamente lo que hace falta simular.
  const vencido = new Date(
    Date.now() - (MINUTOS_DE_TIMEOUT_BARRIDO + 1) * 60_000,
  ).toISOString();
  await actualizarEn(
    alcance,
    corridasInIngesta,
    { estado: "extrayendo", ultimoIntentoEn: vencido, intentos: 1 },
    and(eq(corridasInIngesta.id, corridaId), eq(corridasInIngesta.proyectoId, proyectoId)),
  );

  const resultado = await procesarCorrida(corridaId);

  afirmar(
    "🚨 se reclama de nuevo — 'extrayendo' con ultimo_intento_en vencido SÍ es candidata",
    !(!resultado.ok && resultado.motivo.includes("no se pudo tomar")),
    JSON.stringify(resultado),
  );

  const [corridaFinal] = await db
    .select({ intentos: corridasInIngesta.intentos })
    .from(corridasInIngesta)
    .where(eq(corridasInIngesta.id, corridaId));

  afirmar(
    "y el segundo intento quedó contado (intentos = 2)",
    corridaFinal?.intentos === 2,
    `intentos = ${corridaFinal?.intentos}`,
  );

  await limpiar(corridaId);
}

// ---------------------------------------------------------------------------
console.log("\n  4. correrBarrido() — ya no pre-escribe intentos/ultimo_intento_en");
// ---------------------------------------------------------------------------
{
  const { correrBarrido } = await import("./ingesta/barrido.ts");
  const { MINUTOS_DE_TIMEOUT_BARRIDO, INTENTOS_MAXIMOS_BARRIDO } = await import(
    "./ingesta/config.ts"
  );

  // 4a. Una corrida atorada, con intentos de sobra — el barrido la reencola,
  // y es el claim de `procesarCorrida()` el que suma el intento, no el
  // barrido por su cuenta.
  const atorada = await sembrarCorrida("pendiente");
  const bResultado = await correrBarrido();

  afirmar(
    "encontró la corrida recién sembrada (ultimo_intento_en nulo cuenta como atorada)",
    bResultado.encontradas >= 1,
    `encontradas = ${bResultado.encontradas}`,
  );

  const [atoradaFinal] = await db
    .select({ intentos: corridasInIngesta.intentos, estado: corridasInIngesta.estado })
    .from(corridasInIngesta)
    .where(eq(corridasInIngesta.id, atorada));

  afirmar(
    "intentos quedó en 1 — lo escribió el claim de procesarCorrida(), no un pre-update del barrido",
    atoradaFinal?.intentos === 1,
    `intentos = ${atoradaFinal?.intentos}`,
  );

  await limpiar(atorada);

  // 4b. Una corrida con los intentos agotados: el barrido la marca en error
  // sin llamar a procesarCorrida(), y el `estado in (...)` del update no le
  // pisa un progreso real por encima de una lectura vieja.
  const agotada = await sembrarCorrida("pendiente");
  const vencidoHaceRato = new Date(
    Date.now() - (MINUTOS_DE_TIMEOUT_BARRIDO + 1) * 60_000,
  ).toISOString();
  await actualizarEn(
    alcance,
    corridasInIngesta,
    { estado: "extrayendo", ultimoIntentoEn: vencidoHaceRato, intentos: INTENTOS_MAXIMOS_BARRIDO },
    and(eq(corridasInIngesta.id, agotada), eq(corridasInIngesta.proyectoId, proyectoId)),
  );

  const bResultado2 = await correrBarrido();

  afirmar("marcó exactamente una corrida en error", bResultado2.marcadasEnError === 1);

  const [agotadaFinal] = await db
    .select({ estado: corridasInIngesta.estado, errorTexto: corridasInIngesta.errorTexto })
    .from(corridasInIngesta)
    .where(eq(corridasInIngesta.id, agotada));

  afirmar(
    "y quedó en 'error' con el motivo de intentos agotados",
    agotadaFinal?.estado === "error" && agotadaFinal?.errorTexto?.includes("intentos") === true,
    JSON.stringify(agotadaFinal),
  );

  await limpiar(agotada);
}

// ---------------------------------------------------------------------------
console.log("\n  5. documentoDuplicado() — el candado de archivo de subirDocumento()");
// ---------------------------------------------------------------------------
{
  const { documentoDuplicado } = await import("./queries/ingesta.ts");

  const hash = crypto.randomUUID().replaceAll("-", "");
  const documentoId = crypto.randomUUID();
  await insertarEn(alcance, documentosInIngesta, proyectoId, {
    id: documentoId,
    tipo: "excel",
    nombreArchivo: "prueba-duplicado.xlsx",
    rutaStorage: `${proyectoId}/${documentoId}.xlsx`,
    hashSha256: hash,
    bytes: 100,
    subidoPor: CONTADORA_ID,
    modulo: "gastos",
    metadata: { origen: "prueba" },
  });
  const corridaId = crypto.randomUUID();
  await insertarEn(alcance, corridasInIngesta, proyectoId, {
    id: corridaId,
    documentoId,
    estado: "en_revision",
  });

  const sinHash = await documentoDuplicado(alcance, crypto.randomUUID().replaceAll("-", ""));
  afirmar("un hash que nadie subió no encuentra nada", sinHash === null);

  const conHash = await documentoDuplicado(alcance, hash);
  afirmar("el mismo hash sí lo encuentra", conHash !== null);
  afirmar(
    "y trae la corrida que ya salió de ese documento",
    conHash?.corridaId === corridaId,
    `corridaId = ${conHash?.corridaId}`,
  );

  await limpiar(corridaId);
}

// ---------------------------------------------------------------------------
console.log(
  "\n  6. La forma real del error de documentos_hash_uk — code review de B.2 (hallazgo HIGH)",
);
// ---------------------------------------------------------------------------
{
  // Reproduce el caso que documentoDuplicado() NO puede ver: dos documentos
  // con el MISMO hash, sin pasar por esa consulta — como pasaría si el
  // original viviera en un proyecto fuera del alcance de quien sube ahora.
  // Lo que importa aquí no es documentoDuplicado(), es la FORMA del error
  // que Postgres/Drizzle lanzan cuando el índice único de todos modos
  // rechaza el segundo insert — la comprobación que `app/actions/
  // ingesta.ts::esViolacionDeHashDuplicado()` tiene que acertar.
  const hashCompartido = crypto.randomUUID().replaceAll("-", "");

  const primerDocumentoId = crypto.randomUUID();
  await insertarEn(alcance, documentosInIngesta, proyectoId, {
    id: primerDocumentoId,
    tipo: "excel",
    nombreArchivo: "prueba-hash-compartido-1.xlsx",
    rutaStorage: `${proyectoId}/${primerDocumentoId}.xlsx`,
    hashSha256: hashCompartido,
    bytes: 100,
    subidoPor: CONTADORA_ID,
    modulo: "gastos",
    metadata: { origen: "prueba" },
  });

  const segundoDocumentoId = crypto.randomUUID();
  let errorCapturado: unknown = null;
  try {
    await insertarEn(alcance, documentosInIngesta, proyectoId, {
      id: segundoDocumentoId,
      tipo: "excel",
      nombreArchivo: "prueba-hash-compartido-2.xlsx",
      rutaStorage: `${proyectoId}/${segundoDocumentoId}.xlsx`,
      hashSha256: hashCompartido,
      bytes: 100,
      subidoPor: CONTADORA_ID,
      modulo: "gastos",
      metadata: { origen: "prueba" },
    });
  } catch (error) {
    errorCapturado = error;
  }

  afirmar("el segundo insert con el mismo hash SÍ lanza", errorCapturado !== null);

  const e = errorCapturado as { code?: unknown; cause?: { code?: unknown } } | null;
  afirmar(
    "🚨 y el código 23505 vive en .cause.code, NO en .code de nivel superior",
    e?.code === undefined && e?.cause?.code === "23505",
    `.code = ${JSON.stringify(e?.code)}, .cause?.code = ${JSON.stringify(e?.cause?.code)}`,
  );

  await db.delete(documentosInIngesta).where(eq(documentosInIngesta.id, primerDocumentoId));
  // El segundo insert nunca comprometió una fila — nada que limpiar de él.
}

console.log();
if (fallas) {
  console.log(`  ${fallas} falla(s). El candado de concurrencia no se sostiene.\n`);
  process.exit(1);
}
console.log("  El candado de concurrencia real se sostiene.\n");
