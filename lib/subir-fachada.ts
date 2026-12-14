import "server-only";

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative, resolve, sep } from "node:path";
import { eq, sql } from "drizzle-orm";

import { cruzarClaves, rutaDeMedioEnBucket, validarGeometria, type GeometriaFachada } from "./fachada/geometria.ts";
import { armarFila, evaluarGuardas, parsearArgumentos, USO } from "./fachada/subida.ts";

/**
 * Sube la geometría de la fachada de un proyecto y sus medios — task 066, Fase 6.
 *
 *   npm run fachada:subir -- <geometria.json> <proyecto-slug|id> [--simular]
 *       [--medios <carpeta>] [--permitir-cruce] [--org <slug>] [--confirmar-produccion=<host>]
 *
 * Las geometrías reales viven en `Desarrollo/plataforma/salida/<proyecto>/fachada/` (no se
 * versionan); `Desarrollo/plataforma/fachadas/` solo trae un ejemplo sintético.
 *
 * Con la URL en `DATABASE_URL` EXPLÍCITA (este script no lee `.env.local`: un
 * `--env-file` le pondría la base de producción sin que nadie la haya elegido):
 *
 *   DATABASE_URL=postgres://… npm run fachada:subir -- Desarrollo/plataforma/salida/rd71/fachada/rd71.json ruben_dario_71 --simular
 *
 * Qué hace, en este orden:
 *  1. Valida el JSON con `validarGeometria` (el mismo validador que la pantalla).
 *  2. Resuelve el proyecto (por slug dentro de la organización, o por id).
 *  3. Cruza las claves de la geometría con las unidades reales del proyecto
 *     (`lectura.v_fachada_unidades`). Falla si queda algo en `sin_lugar`,
 *     `sin_unidad` o `repetidas`, salvo con `--permitir-cruce`.
 *  4. Con `--medios`, sube SOLO los archivos que la geometría cita (avisa de los sobrantes) a `expedientes/<proyecto_id>/<ruta>`;
 *     la ruta relativa dentro de la carpeta (siempre `fachada/…`) se valida con
 *     `rutaDeMedioEnBucket`, y toda ruta que la geometría cita debe existir en la carpeta.
 *     Sin `--medios` la fila puede citar archivos que no están en Storage: avisa y
 *     conserva el `fuente_ref.medios` previo.
 *  5. Escribe la geometría (una fila por proyecto) por `insertarEn`/`actualizarEn`,
 *     con `fuente_ref` (archivo, sha256, fecha ISO y medios). Es idempotente en la geometría y el sha256: correrlo dos veces deja la misma geometría (solo cambian `fuente_ref.fecha` y `actualizado_en`).
 *
 * `--simular` hace 1–4 sin escribir nada en la base ni en Storage.
 *
 * Guardas de producción (`lib/fachada/subida.ts`, antes de crear la conexión o el
 * cliente de Storage): cada host que no sea local (la base y, con `--medios` real,
 * `NEXT_PUBLIC_SUPABASE_URL`) exige su propio `--confirmar-produccion=<host>`; base
 * local con Supabase remoto (o al revés) aborta por inconsistencia. Una bandera
 * desconocida o con `=` sale con código 2. En producción solo lo corre una persona,
 * con aprobación y respaldo (CLAUDE.md).
 *
 * No escribe `fachada_clave` en las unidades: lo preferible es que las claves de la
 * geometría sean las etiquetas, y así se hizo con RD71. Si algún proyecto necesita una
 * clave distinta, es un paso aparte y con `actualizarEn`.
 *
 * Los imports de base son dinámicos a propósito: la guarda de producción tiene que
 * correr ANTES de que `db/index.ts` lea `DATABASE_URL` y se conecte.
 */

const BUCKET = "expedientes";
const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAMANIO_MAX = 52_428_800;

function fallar(mensaje: string, lineas: string[] = []): never {
  console.error(`✖ ${mensaje}`);
  for (const l of lineas) console.error(`  - ${l}`);
  process.exit(1);
}

/** Todos los archivos de una carpeta, con su ruta relativa en formato `a/b/c.ext`. */
function archivosDe(carpeta: string): { abs: string; rel: string }[] {
  const salida: { abs: string; rel: string }[] = [];
  const recorrer = (dir: string): void => {
    for (const nombre of readdirSync(dir)) {
      const abs = join(dir, nombre);
      if (statSync(abs).isDirectory()) recorrer(abs);
      else salida.push({ abs, rel: relative(carpeta, abs).split(sep).join("/") });
    }
  };
  recorrer(carpeta);
  return salida;
}

function rutasCitadas(g: GeometriaFachada): string[] {
  const r = new Set<string>();
  if (g.medios?.portada) r.add(g.medios.portada);
  for (const x of g.medios?.galeria ?? []) r.add(x.ruta);
  for (const v of g.medios?.vistas ?? []) r.add(v.ruta);
  return [...r];
}

async function main(): Promise<void> {
  const parseo = parsearArgumentos(process.argv.slice(2));
  if (!parseo.ok) {
    console.error(`✖ ${parseo.error}
${USO}`);
    process.exit(2);
  }
  const { archivoJson, proyectoRef, simular, permitirCruce, carpetaMedios, orgSlug, confirmados } = parseo.valor;

  // --- Guardas (antes de crear cualquier conexión o cliente) -------------------
  const guardas = evaluarGuardas({
    databaseUrl: process.env.DATABASE_URL,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    subeMedios: carpetaMedios !== undefined && !simular,
    confirmados,
  });
  if (!guardas.ok) fallar(guardas.error);
  for (const aviso of guardas.avisos) console.warn(`⚠️  ${aviso}`);

  // --- 1. Validar -------------------------------------------------------------
  let crudo: unknown;
  try {
    crudo = JSON.parse(readFileSync(archivoJson, "utf8"));
  } catch (e) {
    fallar(`No se pudo leer "${archivoJson}" como JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const validada = validarGeometria(crudo);
  if (!validada.ok) fallar(`"${archivoJson}" no pasa el validador de geometría:`, validada.errores);
  const geometria = validada.geometria;
  console.log(
    `Geometría válida: ${geometria.cuerpos.length} cuerpos, ${geometria.niveles.length} niveles, ${Object.keys(geometria.unidades).length} unidades.`,
  );

  // --- 2. Proyecto ------------------------------------------------------------
  const { resolverOperacion, proyectoPorSlug } = await import("./sembrar-comun.ts");
  const { actualizarEn, insertarEn, seleccionarEn } = await import("./db/alcance.ts");
  const { fachadasInCanonico } = await import("./db/schema.ts");
  const { unidadesDeFachada } = await import("./queries/fachada.ts");

  const op0 = await resolverOperacion(orgSlug);
  let op = op0;
  let proyectoId: string;
  if (UUID.test(proyectoRef)) {
    if (!op0.alcance.proyectoIds.includes(proyectoRef.toLowerCase())) {
      fallar(`El operador no alcanza el proyecto ${proyectoRef}.`);
    }
    proyectoId = proyectoRef.toLowerCase();
  } else {
    proyectoId = await proyectoPorSlug(op0, proyectoRef);
  }
  // Del alcance del operador, solo este proyecto: todo lo que sigue se acota a él.
  op = { ...op0, alcance: { ...op0.alcance, proyectoIds: [proyectoId] } };
  console.log(`Proyecto: ${proyectoRef} (${proyectoId})${simular ? "  [SIMULACIÓN: no se escribe nada]" : ""}`);

  // --- 3. Cruce de claves -----------------------------------------------------
  const filas = await unidadesDeFachada(op.alcance, proyectoId);
  const cruce = cruzarClaves(geometria, filas);
  const enGeometria = Object.keys(geometria.unidades).length;
  console.log(`Unidades en la base: ${filas.length}; claves en la geometría: ${enGeometria}.`);
  console.log(`  sin_lugar  (en la base, sin lugar en la geometría): ${cruce.sin_lugar.length}${cruce.sin_lugar.length ? " → " + cruce.sin_lugar.join(", ") : ""}`);
  console.log(`  sin_unidad (lugar en la geometría, sin unidad):     ${cruce.sin_unidad.length}${cruce.sin_unidad.length ? " → " + cruce.sin_unidad.join(", ") : ""}`);
  console.log(`  repetidas  (claves repetidas en la base):           ${cruce.repetidas.length}${cruce.repetidas.length ? " → " + cruce.repetidas.join(", ") : ""}`);
  const hayCruce = cruce.sin_lugar.length + cruce.sin_unidad.length + cruce.repetidas.length > 0;
  if (hayCruce && !permitirCruce) {
    fallar("El cruce de claves no está limpio. Corrige la geometría o las etiquetas, o usa --permitir-cruce si es a propósito.");
  }
  if (hayCruce) console.warn("⚠️  Cruce con diferencias aceptado por --permitir-cruce.");

  // --- 4. Medios --------------------------------------------------------------
  const citadas = rutasCitadas(geometria);
  const subidas: { abs: string; rel: string; destino: string; mime: string }[] = [];
  if (carpetaMedios) {
    const raiz = resolve(carpetaMedios);
    if (!existsSync(raiz) || !statSync(raiz).isDirectory()) fallar(`--medios: "${carpetaMedios}" no es una carpeta.`);
    const archivos = archivosDe(raiz);
    const porRuta = new Map(archivos.map((a) => [a.rel, a]));
    const problemas: string[] = [];
    // Solo lo que la geometría cita: lo demás de la carpeta no se sube.
    for (const rel of citadas) {
      const a = porRuta.get(rel);
      if (!a) {
        problemas.push(`la geometría cita "${rel}" y no está en la carpeta de medios`);
        continue;
      }
      const destino = rutaDeMedioEnBucket(proyectoId, rel);
      const mime = MIME[extname(rel).toLowerCase()];
      if (!destino) problemas.push(`"${rel}": ruta no válida (debe ser relativa y estar dentro de fachada/)`);
      else if (!mime) problemas.push(`"${rel}": solo JPG, PNG o WebP`);
      else {
        const bytes = statSync(a.abs).size;
        if (bytes <= 0 || bytes > TAMANIO_MAX) problemas.push(`"${rel}": pesa ${bytes} bytes; máximo ${TAMANIO_MAX}`);
        else subidas.push({ ...a, destino, mime });
      }
    }
    if (problemas.length > 0) fallar("Medios con problemas:", problemas);
    const sobrantes = archivos.filter((a) => !citadas.includes(a.rel)).map((a) => a.rel);
    if (sobrantes.length > 0) {
      console.warn(`⚠️  ${sobrantes.length} archivo(s) de la carpeta no los cita la geometría y NO se suben: ${sobrantes.join(", ")}`);
    }
    console.log(`Medios: ${subidas.length} archivo(s) para ${BUCKET}/${proyectoId}/…`);
  } else if (citadas.length > 0) {
    console.warn(
      `⚠️  La geometría cita ${citadas.length} archivo(s) de medios y no se subirá ninguno (falta --medios): la fila citará archivos que quizá no existen en Storage.`,
    );
  }

  const [ya] = await seleccionarEn(op.alcance, fachadasInCanonico, eq(fachadasInCanonico.proyectoId, proyectoId)).limit(1);
  if (simular) {
    for (const s of subidas) console.log(`  [simulación] subiría ${s.destino}`);
    console.log(`[simulación] ${ya ? "actualizaría" : "insertaría"} la fachada del proyecto. No se escribió nada.`);
    return;
  }

  // Los medios van primero: si una subida falla, no se llega a escribir la fila.
  if (subidas.length > 0) {
    const { crearClienteServicio } = await import("./supabase/servicio.ts");
    const supabase = await crearClienteServicio();
    for (const s of subidas) {
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(s.destino, readFileSync(s.abs), { contentType: s.mime, upsert: true });
      if (error) throw new Error(`No se pudo subir ${s.destino}: ${error.message}`);
      console.log(`  subido ${s.destino}`);
    }
  }

  // --- 5. Escribir la geometría -----------------------------------------------
  const fila = armarFila({
    geometria,
    bytesDelArchivo: readFileSync(archivoJson),
    nombreArchivo: basename(archivoJson),
    mediosSubidos: carpetaMedios ? subidas.map((s) => s.rel) : null,
    fuenteRefPrevio: ya?.fuenteRef,
    fecha: new Date().toISOString(),
  });
  if (ya) {
    const escritas = await actualizarEn(
      op.alcance,
      fachadasInCanonico,
      { ...fila, actualizadoEn: sql`now()` },
      eq(fachadasInCanonico.proyectoId, proyectoId),
    );
    if (escritas.length !== 1) throw new Error(`Se actualizaron ${escritas.length} fachadas, se esperaba 1.`);
    console.log("Fachada actualizada.");
  } else {
    await insertarEn(op.alcance, fachadasInCanonico, proyectoId, fila);
    console.log("Fachada insertada.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
