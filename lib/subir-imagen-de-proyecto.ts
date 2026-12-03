import "server-only";

import { readFileSync, statSync } from "node:fs";
import { and, eq } from "drizzle-orm";

import { db } from "./db/index.ts";
import { proyectosInCanonico } from "./db/schema.ts";
import { rutaDeStorage, TAMANIO_MAX } from "./expediente.ts";
import type { Operacion } from "./sembrar-comun.ts";
import { crearClienteServicio } from "./supabase/servicio.ts";

/**
 * Sube una imagen a nivel proyecto (portada, 042; foto del mosaico, 043) al
 * bucket privado `expedientes` en `{proyectoId}/{carpeta}/{uuid}.ext` —la
 * carpeta que exige el `check` de cada migración— y la registra en la columna
 * correspondiente de `canonico.proyectos`. Si ya había una, borra el objeto
 * viejo después de actualizar la fila; si el `update` falla, borra el nuevo.
 *
 * `proyectos` no es `TablaAcotable` (es la raíz del alcance): el `update` va
 * con el cliente crudo, acotado por id **y** organización del operador.
 */

const BUCKET = "expedientes";
const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const COLUMNA = {
  portada: proyectosInCanonico.portadaRuta,
  mosaico: proyectosInCanonico.mosaicoRuta,
} as const;

export type CarpetaDeImagen = keyof typeof COLUMNA;

export async function subirImagenDeProyecto(
  op: Operacion,
  proyectoId: string,
  carpeta: CarpetaDeImagen,
  rutaLocal: string,
): Promise<string> {
  const extension = rutaLocal.slice(rutaLocal.lastIndexOf(".")).toLowerCase();
  const mime = MIME[extension];
  if (!mime) throw new Error(`"${rutaLocal}": solo JPG, PNG o WebP.`);
  const bytes = statSync(rutaLocal).size;
  if (bytes <= 0 || bytes > TAMANIO_MAX) throw new Error(`"${rutaLocal}" pesa ${bytes} bytes; máximo ${TAMANIO_MAX}.`);

  const columna = COLUMNA[carpeta];
  const filtro = and(eq(proyectosInCanonico.id, proyectoId), eq(proyectosInCanonico.organizacionId, op.organizacionId));
  const [actual] = await db.select({ ruta: columna }).from(proyectosInCanonico).where(filtro);

  const nueva = rutaDeStorage(proyectoId, carpeta, crypto.randomUUID(), mime);
  const supabase = await crearClienteServicio();
  const { error } = await supabase.storage.from(BUCKET).upload(nueva, readFileSync(rutaLocal), { contentType: mime, upsert: false });
  if (error) throw new Error(`No se pudo subir: ${error.message}`);

  try {
    const valores = carpeta === "portada" ? { portadaRuta: nueva } : { mosaicoRuta: nueva };
    const escritas = await db.update(proyectosInCanonico).set(valores).where(filtro).returning({ id: proyectosInCanonico.id });
    if (escritas.length !== 1) throw new Error(`Se actualizaron ${escritas.length} proyectos, se esperaba 1.`);
  } catch (falla) {
    const { error: errorLimpieza } = await supabase.storage.from(BUCKET).remove([nueva]);
    if (errorLimpieza) console.warn(`⚠️ Quedó huérfano en el bucket: ${nueva} (${errorLimpieza.message})`);
    throw falla;
  }

  if (actual?.ruta) {
    const { error: errorViejo } = await supabase.storage.from(BUCKET).remove([actual.ruta]);
    if (errorViejo) console.warn(`⚠️ No se borró la imagen anterior: ${actual.ruta} (${errorViejo.message})`);
  }
  return nueva;
}
