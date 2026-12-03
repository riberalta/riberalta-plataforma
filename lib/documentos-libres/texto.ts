import "server-only";

import mammoth from "mammoth";
import XLSX from "xlsx";

import { FORMATOS_LIBRES, type ExtensionLibre } from "./formatos.ts";
import { transcribir, type Pagina } from "./modelo.ts";

/**
 * El texto de un documento libre, por página u hoja — task 062 §3.3.
 *
 * | Formato             | Cómo                                            |
 * |---------------------|-------------------------------------------------|
 * | PDF, JPG, PNG, WebP | el modelo de transcripción (`modelo.ts`)        |
 * | .docx               | `mammoth` (texto plano, sin estilos)            |
 * | .xlsx, .xls, .csv   | SheetJS, una "página" por hoja, como CSV        |
 * | .txt                | tal cual                                        |
 *
 * Todos los PDF van al modelo, tengan o no capa de texto: el modelo lee bien
 * las dos y así hay un solo camino (y una librería de PDF menos en el
 * servidor). Los 7 contratos de Águilas son escaneos sin capa de texto.
 *
 * Un .docx no tiene páginas: se parte en secciones de ~6,000 caracteres por
 * párrafo, para que la cita diga "sección n" y no "todo el documento".
 */

export type MetodoDeTexto = "ocr_modelo" | "docx" | "hoja" | "texto";

export type TextoDeDocumento = {
  readonly paginas: readonly Pagina[];
  readonly metodo: MetodoDeTexto;
  /** Modelo de transcripción, si se usó. */
  readonly modelo: string | null;
};

/** ~50 páginas de contrato. Más que esto no es un contrato: se pide partirlo. */
export const MAX_CARACTERES = 200_000;
const CARACTERES_POR_SECCION = 6_000;

export class DocumentoIlegible extends Error {}

function enSecciones(texto: string): Pagina[] {
  const parrafos = texto.split(/\n{2,}/);
  const secciones: string[] = [];
  let actual = "";
  for (const p of parrafos) {
    if (actual && actual.length + p.length > CARACTERES_POR_SECCION) {
      secciones.push(actual.trim());
      actual = "";
    }
    actual += `${p}\n\n`;
  }
  if (actual.trim()) secciones.push(actual.trim());
  return secciones.map((texto, i) => ({ pagina: i + 1, texto }));
}

function hojas(bytes: Uint8Array): Pagina[] {
  let libro;
  try {
    libro = XLSX.read(bytes, { type: "array", cellDates: false, dense: true });
  } catch {
    throw new DocumentoIlegible("El archivo de hoja de cálculo no se pudo abrir.");
  }
  return libro.SheetNames.map((nombre, i) => {
    const csv = XLSX.utils.sheet_to_csv(libro.Sheets[nombre]!, { blankrows: false });
    return { pagina: i + 1, texto: `Hoja: ${nombre}\n${csv}` };
  }).filter((p) => p.texto.split("\n").length > 1);
}

export async function obtenerTexto(bytes: Uint8Array, extension: ExtensionLibre): Promise<TextoDeDocumento> {
  const formato = FORMATOS_LIBRES[extension];
  let resultado: TextoDeDocumento;

  switch (formato.lectura) {
    case "ocr": {
      const { paginas, modelo } = await transcribir(bytes, formato.mime);
      resultado = { paginas, metodo: "ocr_modelo", modelo };
      break;
    }
    case "docx": {
      let texto: string;
      try {
        texto = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
      } catch {
        throw new DocumentoIlegible("El archivo de Word no se pudo abrir. ¿Está dañado o protegido con contraseña?");
      }
      resultado = { paginas: enSecciones(texto), metodo: "docx", modelo: null };
      break;
    }
    case "hoja":
      resultado = { paginas: hojas(bytes), metodo: "hoja", modelo: null };
      break;
    case "texto":
      resultado = { paginas: enSecciones(new TextDecoder("utf-8").decode(bytes)), metodo: "texto", modelo: null };
      break;
  }

  const total = resultado.paginas.reduce((n, p) => n + p.texto.length, 0);
  if (total === 0) throw new DocumentoIlegible("No se encontró texto en el documento.");
  if (total > MAX_CARACTERES) {
    throw new DocumentoIlegible(
      `El documento es muy largo (${Math.round(total / 1000)} mil caracteres). Sube solo el contrato o sus páginas relevantes.`,
    );
  }
  return resultado;
}
