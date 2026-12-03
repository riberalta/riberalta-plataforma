import "server-only";

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { and, eq } from "drizzle-orm";

import { actualizarEn, seleccionarEn } from "./db/alcance.ts";
import { unidadesVentaInCanonico } from "./db/schema.ts";
import { proyectoPorSlug, resolverOperacion } from "./sembrar-comun.ts";
import { subirImagenDeProyecto } from "./subir-imagen-de-proyecto.ts";

/**
 * Foto del edificio y posición de cada unidad para el mosaico del resumen —
 * task 047, migración 043.
 *
 *   npm run proyecto:mosaico -- <mosaico.json>
 *
 * `{ organizacion_slug, proyecto_slug, imagen, posiciones: { "<etiqueta>":
 * { x, y } } }` — `imagen` relativa al JSON; x/y en % (0–100) del ancho y
 * alto de la imagen. Todo se valida antes de subir nada.
 *
 * Orden deliberado: primero las posiciones (por la frontera, `actualizarEn`),
 * después la foto. Una unidad que no viene en el JSON **pierde** su posición
 * anterior —no puede quedarse con la de una foto vieja— y la pantalla la lista
 * como "sin ubicar". Si algo falla a medias, volver a correr el script es
 * seguro: escribe todo otra vez.
 */

type Archivo = {
  organizacion_slug: string;
  proyecto_slug: string;
  imagen: string;
  posiciones: Record<string, { x: number; y: number }>;
};

function enRango(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
}

async function main(): Promise<void> {
  const ruta = process.argv[2];
  if (!ruta) throw new Error("Uso: npm run proyecto:mosaico -- <mosaico.json>");
  const archivo = JSON.parse(readFileSync(ruta, "utf-8")) as Archivo;
  if (
    typeof archivo?.organizacion_slug !== "string" ||
    typeof archivo.proyecto_slug !== "string" ||
    typeof archivo.imagen !== "string" ||
    typeof archivo.posiciones !== "object" ||
    archivo.posiciones === null
  ) {
    throw new Error("JSON inválido: faltan organizacion_slug, proyecto_slug, imagen o posiciones.");
  }

  const op = await resolverOperacion(archivo.organizacion_slug);
  const proyectoId = await proyectoPorSlug(op, archivo.proyecto_slug);
  const unidades = await seleccionarEn(op.alcance, unidadesVentaInCanonico, eq(unidadesVentaInCanonico.proyectoId, proyectoId));
  const porEtiqueta = new Map(unidades.map((u) => [u.etiqueta, u.id]));

  for (const [etiqueta, p] of Object.entries(archivo.posiciones)) {
    if (!porEtiqueta.has(etiqueta)) throw new Error(`La unidad "${etiqueta}" no existe en el proyecto.`);
    if (!enRango(p?.x) || !enRango(p?.y)) throw new Error(`"${etiqueta}": x/y deben ser números entre 0 y 100.`);
  }

  const imagen = resolve(dirname(resolve(ruta)), archivo.imagen);

  for (const unidad of unidades) {
    const p = archivo.posiciones[unidad.etiqueta];
    const escritas = await actualizarEn(
      op.alcance,
      unidadesVentaInCanonico,
      p ? { mosaicoX: p.x.toFixed(2), mosaicoY: p.y.toFixed(2) } : { mosaicoX: null, mosaicoY: null },
      and(eq(unidadesVentaInCanonico.proyectoId, proyectoId), eq(unidadesVentaInCanonico.id, unidad.id)),
    );
    if (escritas.length !== 1) throw new Error(`"${unidad.etiqueta}" actualizó ${escritas.length} filas.`);
  }
  console.log(`Posiciones: ${Object.keys(archivo.posiciones).length} de ${unidades.length} unidades.`);
  console.log(`Foto: ${await subirImagenDeProyecto(op, proyectoId, "mosaico", imagen)}`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
