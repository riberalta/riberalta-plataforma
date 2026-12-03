import "server-only";

import { proyectoPorSlug, resolverOperacion } from "./sembrar-comun.ts";
import { subirImagenDeProyecto } from "./subir-imagen-de-proyecto.ts";

/**
 * Pone (o cambia) la portada de un proyecto — task 046, migración 042.
 *
 *   npm run proyecto:portada -- <proyecto-slug> <imagen.jpg|png|webp> [org-slug]
 *
 * La subida y su limpieza viven en `subir-imagen-de-proyecto.ts`.
 */
async function main(): Promise<void> {
  const [slug, ruta, orgSlug = "riberalta"] = process.argv.slice(2);
  if (!slug || !ruta) throw new Error("Uso: npm run proyecto:portada -- <proyecto-slug> <imagen> [org-slug]");
  const op = await resolverOperacion(orgSlug);
  const proyectoId = await proyectoPorSlug(op, slug);
  console.log(`Portada de "${slug}": ${await subirImagenDeProyecto(op, proyectoId, "portada", ruta)}`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
