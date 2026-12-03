import "server-only";

import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
// Relativos y con extensión, como `lib/ingesta/extractor.ts`.
import { actualizarEn, insertarEn, seleccionarEn, type Alcance } from "../db/alcance.ts";
import { db } from "../db/index.ts";
import { corridasInIngesta, documentoTextoInIngesta, renglonesInIngesta } from "../db/schema.ts";
import { contextoDeInterpretacion, documentoLibre, textoDeDocumento } from "../queries/documentos-libres.ts";
import { crearClienteServicio } from "../supabase/servicio.ts";
import { indexarCifras } from "./candado-cifras.ts";
import { ExtraccionInvalida, validarExtraccion } from "./esquemas.ts";
import { extensionLibre } from "./formatos.ts";
import { DECISIONES_VACIAS, interpretar, type Decisiones, type Resultado } from "./interpretar.ts";
import { extraerTerminos, ModeloNoDisponible, PROMPT_VERSION, type Pagina } from "./modelo.ts";
import { DocumentoIlegible, obtenerTexto } from "./texto.ts";

/**
 * La corrida en modo `documento` — task 062 §3.1. La llama
 * `procesarCorrida()` (`lib/ingesta/extractor.ts`) después de ganar el claim,
 * así que hereda el candado de concurrencia, el disparo con `after()` y el
 * barrido de `pg_cron` sin nada nuevo.
 *
 *   descargar (bucket `expedientes`) → huella → texto por página (se guarda;
 *   un reintento no vuelve a pagar la transcripción) → extraer términos →
 *   interpretar (candado + expansión, código) → renglones → `en_revision`
 *
 * **Nada de esto escribe en `canonico`.** El agente propone; `aplicar_corrida`
 * escribe solo cuando un humano confirma en la pantalla.
 */

export type ResultadoDocumento =
  | { ok: true; estado: "en_revision"; leidos: number; ok_: number; duda: number }
  | { ok: false; motivo: string };

async function marcar(
  alcance: Alcance,
  corridaId: string,
  cambios: Partial<typeof corridasInIngesta.$inferInsert>,
): Promise<void> {
  await actualizarEn(alcance, corridasInIngesta, cambios, eq(corridasInIngesta.id, corridaId));
}

async function fallar(alcance: Alcance, corridaId: string, motivo: string): Promise<ResultadoDocumento> {
  await marcar(alcance, corridaId, { estado: "error", errorTexto: motivo, terminadaEn: new Date().toISOString() });
  return { ok: false, motivo };
}

/** El texto guardado, o lo lee y lo guarda. También lo usa la ficha de proyecto (task 065). */
export async function textoGuardadoOLeido(
  alcance: Alcance,
  proyectoId: string,
  documentoId: string,
  bytes: () => Promise<Uint8Array>,
  nombreArchivo: string,
): Promise<{ paginas: Pagina[]; modeloOcr: string | null }> {
  const guardado = await textoDeDocumento(alcance, proyectoId, documentoId);
  if (guardado.length > 0) return { paginas: guardado, modeloOcr: null };

  const extension = extensionLibre(nombreArchivo);
  if (!extension) throw new DocumentoIlegible(`"${nombreArchivo}" no es un formato que se pueda leer.`);
  const texto = await obtenerTexto(await bytes(), extension);
  await insertarEn(
    alcance,
    documentoTextoInIngesta,
    proyectoId,
    texto.paginas.map((p) => ({ documentoId, pagina: p.pagina, texto: p.texto, metodo: texto.metodo })),
  );
  return { paginas: [...texto.paginas], modeloOcr: texto.modelo };
}

/**
 * Reemplaza los renglones de la corrida por los de una interpretación y deja
 * la corrida en `en_revision`. La comparten la primera lectura y "Guardar
 * correcciones".
 *
 * 🚨 Mismo borrado crudo que `extractor.ts` (no hay puerta `eliminarEn`; la
 * brecha está documentada allá), acotado por corrida Y organización.
 */
export async function escribirInterpretacion(
  alcance: Alcance,
  proyectoId: string,
  corridaId: string,
  resultado: Resultado,
  extra: Partial<typeof corridasInIngesta.$inferInsert> = {},
): Promise<{ leidos: number; ok_: number; duda: number }> {
  await db
    .delete(renglonesInIngesta)
    .where(and(eq(renglonesInIngesta.corridaId, corridaId), eq(renglonesInIngesta.organizacionId, alcance.organizacionId)));

  const estado = resultado.listo ? "aprobado" : "propuesto";
  const abiertas = resultado.interpretacion.dudas.filter((d) => !d.resuelta);
  if (resultado.renglones.length > 0) {
    await insertarEn(
      alcance,
      renglonesInIngesta,
      proyectoId,
      resultado.renglones.map((r) => ({
        corridaId,
        hoja: "documento",
        fila: r.fila,
        crudo: r.crudo,
        propuesta: r.propuesta,
        destino: r.destino,
        businessKey: r.businessKey,
        estado,
        confianza: resultado.listo ? "1.000" : "0.500",
        motivoDuda: resultado.listo ? null : (abiertas[0]?.codigo ?? null),
      })),
    );
  }

  const duda = resultado.listo ? 0 : resultado.renglones.length;
  await marcar(alcance, corridaId, {
    ...extra,
    estado: "en_revision",
    interpretacion: resultado.interpretacion,
    renglonesLeidos: resultado.renglones.length,
    renglonesOk: resultado.renglones.length - duda,
    renglonesDuda: duda,
    errorTexto: abiertas.length > 0 ? `${abiertas.length} punto(s) por revisar antes de aplicar.` : null,
    terminadaEn: new Date().toISOString(),
  });
  return { leidos: resultado.renglones.length, ok_: resultado.renglones.length - duda, duda };
}

/**
 * Toma la corrida para guardar correcciones: `en_revision` → `extrayendo`
 * con un `UPDATE … WHERE estado = 'en_revision'` (el claim de
 * `reclamarCorrida()`). Sin esto, "Guardar correcciones" y "Aplicar" en dos
 * pestañas podían cruzarse: la promoción terminaba y el guardado regresaba la
 * corrida a revisión borrando renglones ya promovidos. Mientras está tomada,
 * `aplicar_corrida` la rechaza (exige `en_revision`); `ultimo_intento_en`
 * fresco evita que el barrido la tome por atorada.
 */
export async function reclamarParaCorregir(alcance: Alcance, corridaId: string): Promise<boolean> {
  const tomadas = await actualizarEn(
    alcance,
    corridasInIngesta,
    { estado: "extrayendo", paso: "validar", ultimoIntentoEn: new Date().toISOString() },
    eq(corridasInIngesta.id, corridaId),
    eq(corridasInIngesta.estado, "en_revision"),
  );
  return tomadas.length > 0;
}

/** Si guardar correcciones falla después del claim, la corrida vuelve a revisión tal como estaba. */
export async function soltarCorreccion(alcance: Alcance, corridaId: string): Promise<void> {
  await actualizarEn(
    alcance,
    corridasInIngesta,
    { estado: "en_revision" },
    eq(corridasInIngesta.id, corridaId),
    eq(corridasInIngesta.estado, "extrayendo"),
  );
}

/** Re-interpreta con las decisiones y correcciones del usuario, sin volver a llamar al modelo. */
export async function reinterpretar(
  alcance: Alcance,
  proyectoId: string,
  documentoId: string,
  extraccion: Parameters<typeof interpretar>[0],
  decisiones: Decisiones,
): Promise<Resultado> {
  const [paginas, contexto] = await Promise.all([
    textoDeDocumento(alcance, proyectoId, documentoId),
    contextoDeInterpretacion(alcance, proyectoId, documentoId),
  ]);
  const indice = indexarCifras(paginas.map((p) => p.texto).join("\n"));
  return interpretar(extraccion, indice, contexto, decisiones);
}

export async function procesarDocumentoLibre(
  alcance: Alcance,
  proyectoId: string,
  corridaId: string,
  documentoId: string,
): Promise<ResultadoDocumento> {
  const documento = await documentoLibre(alcance, proyectoId, documentoId);
  if (!documento?.rutaStorage) return fallar(alcance, corridaId, "El documento de esta corrida no tiene archivo.");

  // Review del 062: si la corrida ya tiene interpretación, ya se leyó y
  // alguien la estaba corrigiendo cuando el proceso murió (quedó en
  // `extrayendo` tras `reclamarParaCorregir`). Volver a llamar al modelo
  // pisaría en silencio las correcciones: se regresa a revisión tal cual.
  const [previa] = await seleccionarEn(alcance, corridasInIngesta, eq(corridasInIngesta.id, corridaId));
  if (previa?.interpretacion) {
    await marcar(alcance, corridaId, { estado: "en_revision" });
    return { ok: true, estado: "en_revision", leidos: previa.renglonesLeidos, ok_: previa.renglonesOk, duda: previa.renglonesDuda };
  }

  let bytesEnCache: Uint8Array | null = null;
  const bytes = async (): Promise<Uint8Array> => {
    if (bytesEnCache) return bytesEnCache;
    const supabase = await crearClienteServicio();
    const { data, error } = await supabase.storage.from("expedientes").download(documento.rutaStorage!);
    if (error || !data) throw new DocumentoIlegible(`No se pudo descargar el archivo: ${error?.message ?? "sin detalle"}`);
    const leidos = new Uint8Array(await data.arrayBuffer());
    // La huella la mandó el navegador al registrar: aquí se comprueba contra
    // los bytes reales, para que el candado de duplicados no dependa de él.
    const huella = createHash("sha256").update(leidos).digest("hex");
    if (documento.hashSha256 && huella !== documento.hashSha256) {
      throw new DocumentoIlegible("El archivo guardado no coincide con su huella. Súbelo otra vez.");
    }
    bytesEnCache = leidos;
    return leidos;
  };

  try {
    await marcar(alcance, corridaId, { paso: "extraer" });
    const { paginas, modeloOcr } = await textoGuardadoOLeido(alcance, proyectoId, documentoId, bytes, documento.nombreArchivo);

    const contexto = await contextoDeInterpretacion(alcance, proyectoId, documentoId);
    const { crudo, modelo } = await extraerTerminos(paginas, {
      tipoElegido: documento.tipoElegido,
      unidades: contexto.unidades.map((u) => u.etiqueta),
      partidas: contexto.partidas.map((p) => p.nombre),
    });
    const extraccion = validarExtraccion(crudo);

    await marcar(alcance, corridaId, { paso: "validar" });
    const indice = indexarCifras(paginas.map((p) => p.texto).join("\n"));
    const resultado = interpretar(extraccion, indice, contexto, DECISIONES_VACIAS);

    const conteos = await escribirInterpretacion(alcance, proyectoId, corridaId, resultado, {
      modelo: modeloOcr ? `${modeloOcr} + ${modelo}` : modelo,
      promptVersion: PROMPT_VERSION,
    });
    return { ok: true, estado: "en_revision", ...conteos };
  } catch (error) {
    if (error instanceof DocumentoIlegible || error instanceof ModeloNoDisponible || error instanceof ExtraccionInvalida) {
      return fallar(alcance, corridaId, error.message);
    }
    const motivo = error instanceof Error ? error.message : String(error);
    console.error(`[documentos-libres] corrida ${corridaId}`, error);
    return fallar(alcance, corridaId, `No se pudo leer el documento: ${motivo}`);
  }
}
