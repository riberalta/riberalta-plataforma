import "server-only";

import { readFileSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { and, eq, isNull } from "drizzle-orm";

import { actualizarEn, insertarEn, seleccionarEn } from "./db/alcance.ts";
import { contratosObraInCanonico, documentosInIngesta, licenciasInCanonico } from "./db/schema.ts";
import {
  esLiga,
  rutaDeStorageDeProyecto,
  TIPO_INGESTA_POR_LIGA,
  validarDocumentoDeProyecto,
  type Liga,
  type MetadataDeDocumentoDeProyecto,
} from "./documentos.ts";
import { nombreSeguro } from "./expediente.ts";
import { proyectoPorSlug, resolverOperacion } from "./sembrar-comun.ts";
import { crearClienteServicio } from "./supabase/servicio.ts";

/**
 * Sube en lote documentos de proyecto (el PDF de una licencia o de un contrato
 * de obra) y los liga — task 060. Hace lo mismo que `guardarLicencia()` /
 * `ligarDocumentoAContratoDeObra()` (`app/actions/documentos.ts`), archivo por
 * archivo: misma validación, misma ruta `{proyecto}/proyecto/{uuid}.ext` en el
 * bucket privado `expedientes`, misma fila por la puerta, misma liga por la
 * puerta. Si la fila falla, se borra el objeto; si la liga falla, se deshace.
 *
 *   npm run documentos:subir -- <manifiesto.json>
 *
 * Manifiesto: `{ proyecto_slug, archivos: [{ liga: "licencia" | "contrato_obra",
 * nombre: "<nombre exacto de la licencia>" | codigo: "<folio del contrato>",
 * ruta, nombre_archivo? }] }`; `ruta` relativa al manifiesto.
 * Idempotente: una licencia/contrato que ya tiene documento se salta.
 */

const BUCKET = "expedientes";
const MIME_POR_EXTENSION: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

type Manifiesto = {
  proyecto_slug: string;
  archivos: { liga: string; nombre?: string; codigo?: string; ruta: string; nombre_archivo?: string }[];
};

function norm(s: string): string {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

async function main(): Promise<void> {
  const rutaManifiesto = process.argv[2];
  if (!rutaManifiesto) throw new Error("Uso: npm run documentos:subir -- <manifiesto.json>");
  const base = dirname(resolve(rutaManifiesto));
  const manifiesto = JSON.parse(readFileSync(rutaManifiesto, "utf-8")) as Manifiesto;

  const op = await resolverOperacion("riberalta");
  const proyectoId = await proyectoPorSlug(op, manifiesto.proyecto_slug);
  const licencias = await seleccionarEn(op.alcance, licenciasInCanonico, eq(licenciasInCanonico.proyectoId, proyectoId));
  const contratos = await seleccionarEn(
    op.alcance,
    contratosObraInCanonico,
    and(eq(contratosObraInCanonico.proyectoId, proyectoId), isNull(contratosObraInCanonico.conocidoHasta), isNull(contratosObraInCanonico.vigenteHasta)),
  );

  // Todo se valida antes de subir el primero.
  const plan = manifiesto.archivos.map((a, i) => {
    if (!esLiga(a.liga)) throw new Error(`archivos[${i}]: liga "${a.liga}" desconocida.`);
    const liga: Liga = a.liga;
    const local = resolve(base, a.ruta);
    const extension = local.slice(local.lastIndexOf(".")).toLowerCase();
    const mime = MIME_POR_EXTENSION[extension];
    if (!mime) throw new Error(`archivos[${i}]: extensión "${extension}" no aceptada.`);
    const bytes = statSync(local).size;
    const validacion = validarDocumentoDeProyecto(mime, bytes);
    if (!validacion.ok) throw new Error(`archivos[${i}]: ${validacion.mensaje}`);

    let ligaId: string;
    let yaTiene: boolean;
    let etiqueta: string;
    if (liga === "licencia") {
      const l = licencias.find((x) => norm(x.nombre) === norm(a.nombre ?? ""));
      if (!l) throw new Error(`archivos[${i}]: no existe la licencia "${a.nombre}" en ${manifiesto.proyecto_slug}.`);
      ligaId = l.id; yaTiene = l.documentoId !== null; etiqueta = l.nombre;
    } else {
      const c = contratos.find((x) => (x.codigo ?? "") === (a.codigo ?? ""));
      if (!c) throw new Error(`archivos[${i}]: no existe un contrato de obra vigente con folio "${a.codigo}".`);
      ligaId = c.id; yaTiene = c.documentoId !== null; etiqueta = `contrato ${c.codigo ?? c.id}`;
    }
    return { liga, ligaId, yaTiene, etiqueta, local, mime, bytes, nombre: nombreSeguro(a.nombre_archivo ?? basename(local)) };
  });

  const supabase = await crearClienteServicio();
  let subidos = 0;
  let saltados = 0;
  for (const a of plan) {
    if (a.yaTiene) { saltados++; console.log(`  (ya tiene) ${a.etiqueta}`); continue; }

    const documentoId = crypto.randomUUID();
    const ruta = rutaDeStorageDeProyecto(proyectoId, documentoId, a.mime);
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(ruta, readFileSync(a.local), { contentType: a.mime, upsert: false });
    if (error) throw new Error(`No se pudo subir "${a.nombre}": ${error.message}`);

    const metadata: MetadataDeDocumentoDeProyecto = { liga: a.liga, liga_id: a.ligaId, origen: "carga" };
    try {
      await insertarEn(op.alcance, documentosInIngesta, proyectoId, {
        id: documentoId,
        unidadVentaId: null,
        categoria: null,
        tipo: TIPO_INGESTA_POR_LIGA[a.liga],
        nombreArchivo: a.nombre,
        rutaStorage: ruta,
        bytes: a.bytes,
        subidoPor: op.operadorId,
        metadata: { ...metadata, lote: "subir-documentos-desde-manifiesto" },
      });
      const ligados =
        a.liga === "licencia"
          ? await actualizarEn(op.alcance, licenciasInCanonico, { documentoId }, eq(licenciasInCanonico.id, a.ligaId))
          : await actualizarEn(op.alcance, contratosObraInCanonico, { documentoId }, eq(contratosObraInCanonico.id, a.ligaId));
      if (ligados.length !== 1) throw new Error(`no se ligó ${a.etiqueta}`);
    } catch (falla) {
      await supabase.storage.from(BUCKET).remove([ruta]);
      throw falla;
    }
    subidos++;
    console.log(`  ${a.liga.padEnd(13)} ${a.etiqueta} ← ${a.nombre}`);
  }
  console.log(`\nSubidos ${subidos}, ya tenían ${saltados}.`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
