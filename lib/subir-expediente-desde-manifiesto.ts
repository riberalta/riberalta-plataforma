import "server-only";

import { readFileSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { and, eq } from "drizzle-orm";

import { insertarEn, seleccionarEn } from "./db/alcance.ts";
import { documentosInIngesta, unidadesVentaInCanonico } from "./db/schema.ts";
import { nombreSeguro, rutaDeStorage, validarArchivo, type CategoriaMedio } from "./expediente.ts";
import { proyectoPorSlug, resolverOperacion } from "./sembrar-comun.ts";
import { crearClienteServicio } from "./supabase/servicio.ts";

/**
 * Sube en lote renders y planos al expediente de cada unidad — task 042
 * (Rancho Las Águilas). Hace lo mismo que `subirAlExpediente()`
 * (`app/actions/expediente.ts`), archivo por archivo: misma validación de tipo
 * × categoría y tamaño, misma ruta en el bucket privado `expedientes`, misma
 * fila en `ingesta.documentos` por la puerta (`insertarEn`). Si la fila falla,
 * se borra el objeto.
 *
 *   npm run expediente:subir -- <manifiesto.json>
 *
 * Manifiesto: `{ organizacion_slug, proyecto_slug, archivos: [{ etiqueta,
 * categoria, ruta, nombre? }] }`; `ruta` relativa al manifiesto.
 *
 * Idempotente: un archivo con el mismo nombre y categoría en la misma unidad
 * se salta.
 */

const BUCKET = "expedientes";
const MIME_POR_EXTENSION: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

type Manifiesto = {
  organizacion_slug: string;
  proyecto_slug: string;
  archivos: { etiqueta: string; categoria: CategoriaMedio; ruta: string; nombre?: string }[];
};

function mimeDe(ruta: string): string {
  const extension = ruta.slice(ruta.lastIndexOf(".")).toLowerCase();
  const mime = MIME_POR_EXTENSION[extension];
  if (!mime) throw new Error(`"${ruta}": extensión no aceptada.`);
  return mime;
}

async function main(): Promise<void> {
  const rutaManifiesto = process.argv[2];
  if (!rutaManifiesto) throw new Error("Uso: npm run expediente:subir -- <manifiesto.json>");
  const base = dirname(resolve(rutaManifiesto));
  const manifiesto = JSON.parse(readFileSync(rutaManifiesto, "utf-8")) as Manifiesto;

  const op = await resolverOperacion(manifiesto.organizacion_slug);
  const proyectoId = await proyectoPorSlug(op, manifiesto.proyecto_slug);
  const unidades = await seleccionarEn(op.alcance, unidadesVentaInCanonico, eq(unidadesVentaInCanonico.proyectoId, proyectoId));
  const unidadPorEtiqueta = new Map(unidades.map((u) => [u.etiqueta, u.id]));

  // Todo se valida antes de subir el primero: un manifiesto con un error no
  // deja media carga.
  const plan = manifiesto.archivos.map((a, i) => {
    const unidadVentaId = unidadPorEtiqueta.get(a.etiqueta);
    if (!unidadVentaId) throw new Error(`archivos[${i}]: la unidad "${a.etiqueta}" no existe.`);
    const local = resolve(base, a.ruta);
    const mime = mimeDe(local);
    const bytes = statSync(local).size;
    const validacion = validarArchivo(mime, bytes, a.categoria);
    if (!validacion.ok) throw new Error(`archivos[${i}] (${a.ruta}): ${validacion.mensaje}`);
    return { ...a, unidadVentaId, local, mime, bytes, nombre: nombreSeguro(a.nombre ?? basename(local)) };
  });

  // La idempotencia va por (unidad, categoría, nombre): dos archivos distintos
  // con el mismo nombre se saltarían en silencio. Mejor tronar aquí.
  const vistos = new Set<string>();
  for (const a of plan) {
    const llave = `${a.etiqueta}|${a.categoria}|${a.nombre}`;
    if (vistos.has(llave)) throw new Error(`Nombre repetido en el manifiesto: ${llave}`);
    vistos.add(llave);
  }

  const supabase = await crearClienteServicio();
  let subidos = 0;
  let saltados = 0;

  for (const a of plan) {
    const ya = await seleccionarEn(
      op.alcance,
      documentosInIngesta,
      and(
        eq(documentosInIngesta.proyectoId, proyectoId),
        eq(documentosInIngesta.unidadVentaId, a.unidadVentaId),
        eq(documentosInIngesta.categoria, a.categoria),
        eq(documentosInIngesta.nombreArchivo, a.nombre),
      ),
    );
    if (ya.length > 0) {
      saltados++;
      continue;
    }

    const documentoId = crypto.randomUUID();
    const ruta = rutaDeStorage(proyectoId, a.unidadVentaId, documentoId, a.mime);
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(ruta, readFileSync(a.local), { contentType: a.mime, upsert: false });
    if (error) throw new Error(`No se pudo subir "${a.ruta}": ${error.message}`);

    try {
      await insertarEn(op.alcance, documentosInIngesta, proyectoId, {
        id: documentoId,
        unidadVentaId: a.unidadVentaId,
        categoria: a.categoria,
        tipo: a.mime === "application/pdf" ? "otro" : "imagen",
        nombreArchivo: a.nombre,
        rutaStorage: ruta,
        bytes: a.bytes,
        subidoPor: op.operadorId,
        metadata: { origen: "expediente", lote: "subir-expediente-desde-manifiesto" },
      });
    } catch (falla) {
      await supabase.storage.from(BUCKET).remove([ruta]);
      throw falla;
    }
    subidos++;
    console.log(`  ${a.etiqueta.padEnd(6)} ${a.categoria.padEnd(7)} ${a.nombre}`);
  }
  console.log(`\nSubidos ${subidos}, ya estaban ${saltados}.`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
