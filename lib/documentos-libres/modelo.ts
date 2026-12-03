import "server-only";

import { ESQUEMA_JSON_EXTRACCION } from "./esquemas.ts";

/**
 * Las dos llamadas al modelo de la carga libre — task 062 §3.3/§3.4.
 *
 * 1. **Transcribir** (`OCR_MODELO`): un PDF escaneado o una foto → texto por
 *    página, palabra por palabra. Elegido el 28-oct-2026 comparando dos
 *    candidatos contra el escaneo de PH-02 de Águilas: `google/gemini-4-argon`
 *    y `anthropic/claude-sonnet-5.5` leyeron idénticas todas las cifras; el
 *    primero cuesta la mitad (~US$0.04 por contrato de 6 páginas) y no
 *    mete formato markdown en la transcripción.
 * 2. **Extraer** (`EXTRACCION_MODELO`): del texto ya transcrito → los
 *    términos en JSON (`esquemas.ts`), cada cifra con su página y su cita. Es
 *    texto contra texto: el candado de cifras compara lo extraído contra lo
 *    transcrito, y por eso son dos pasos y no uno — si el mismo paso leyera la
 *    imagen y propusiera los términos, el candado no tendría contra qué
 *    comparar.
 *
 * Por OpenRouter con la misma `OPENROUTER_API_KEY` del asistente. `fetch`
 * directo y no el SDK `openai`: las partes `file` y `plugins` son de
 * OpenRouter y el SDK no las tipa.
 *
 * El modelo y `PROMPT_VERSION` quedan en la corrida (auditoría): si un día
 * cambia una lectura, se sabe con qué se hizo.
 */

export const PROMPT_VERSION = "062-v2"; // v2: periodicidad de las series (task 064)

const URL_OPENROUTER = "https://openrouter.ai/api/v1/chat/completions";
const OCR_POR_OMISION = "google/gemini-4-argon";
const EXTRACCION_POR_OMISION = "anthropic/claude-sonnet-5.5";
const TIEMPO_MAXIMO_MS = 240_000;

export class ModeloNoDisponible extends Error {}

export function modeloOcr(): string {
  return process.env.OCR_MODELO?.trim() || OCR_POR_OMISION;
}

export function modeloExtraccion(): string {
  return process.env.EXTRACCION_MODELO?.trim() || EXTRACCION_POR_OMISION;
}

type Parte =
  | { type: "text"; text: string }
  | { type: "file"; file: { filename: string; file_data: string } }
  | { type: "image_url"; image_url: { url: string } };

async function llamar(cuerpo: Record<string, unknown>): Promise<string> {
  const llave = process.env.OPENROUTER_API_KEY;
  if (!llave) throw new ModeloNoDisponible("Falta OPENROUTER_API_KEY.");

  const respuesta = await fetch(URL_OPENROUTER, {
    method: "POST",
    headers: { authorization: `Bearer ${llave}`, "content-type": "application/json" },
    body: JSON.stringify({ temperature: 0, ...cuerpo }),
    signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
  });
  const json = (await respuesta.json().catch(() => null)) as {
    choices?: { message?: { content?: string | null } }[];
    error?: { message?: string };
  } | null;
  if (!respuesta.ok || !json) {
    throw new ModeloNoDisponible(
      `El modelo no respondió (${respuesta.status}): ${json?.error?.message ?? "sin detalle"}`,
    );
  }
  const contenido = json.choices?.[0]?.message?.content;
  if (!contenido) throw new ModeloNoDisponible("El modelo respondió vacío.");
  return contenido;
}

const INSTRUCCION_TRANSCRIBIR =
  "Transcribe este documento palabra por palabra, en español, sin resumir, sin corregir y sin dar formato. " +
  "Antes de cada página escribe una línea exacta '=== PÁGINA n ===' (n desde 1). " +
  "Copia cifras, fechas y montos exactamente como aparecen, incluidos los escritos con letra. " +
  "Si algo es ilegible escribe [ilegible]. No agregues nada que no esté en el documento.";

export type Pagina = { readonly pagina: number; readonly texto: string };

/** Separa la transcripción por los marcadores `=== PÁGINA n ===`. */
export function separarPaginas(transcripcion: string): Pagina[] {
  const partes = transcripcion.split(/^[ \t]*=+\s*P[ÁA]GINA\s+(\d+)\s*=+[ \t]*$/gim);
  if (partes.length < 3) {
    const texto = transcripcion.trim();
    return texto ? [{ pagina: 1, texto }] : [];
  }
  const paginas: Pagina[] = [];
  for (let i = 1; i < partes.length; i += 2) {
    const pagina = Number(partes[i]);
    const texto = (partes[i + 1] ?? "").trim();
    if (Number.isInteger(pagina) && pagina >= 1 && !paginas.some((p) => p.pagina === pagina)) {
      paginas.push({ pagina, texto });
    }
  }
  return paginas;
}

/** Un PDF o una imagen → texto por página. */
export async function transcribir(bytes: Uint8Array, mime: string): Promise<{ paginas: Pagina[]; modelo: string }> {
  const modelo = modeloOcr();
  const base64 = Buffer.from(bytes).toString("base64");
  const archivo: Parte =
    mime === "application/pdf"
      ? { type: "file", file: { filename: "documento.pdf", file_data: `data:application/pdf;base64,${base64}` } }
      : { type: "image_url", image_url: { url: `data:${mime};base64,${base64}` } };

  const texto = await llamar({
    model: modelo,
    plugins: mime === "application/pdf" ? [{ id: "file-parser", pdf: { engine: "native" } }] : undefined,
    messages: [{ role: "user", content: [archivo, { type: "text", text: INSTRUCCION_TRANSCRIBIR }] }],
  });
  return { paginas: separarPaginas(texto), modelo };
}

export type ContextoParaElModelo = {
  readonly tipoElegido: "auto" | "venta" | "obra" | "terreno";
  readonly unidades: readonly string[];
  readonly partidas: readonly string[];
};

function instruccionDeExtraccion(ctx: ContextoParaElModelo): string {
  return [
    "Eres el lector de documentos de una plataforma de desarrollos inmobiliarios en México.",
    "Lee el documento y devuelve SOLO el JSON del esquema. Reglas:",
    "1. TRANSCRIBE, NO CALCULES. Cada cifra (monto, porcentaje, número de pagos, fecha) debe copiarse de lo que el documento dice. Nunca sumes, restes, multipliques, dividas ni redondees. Si el documento no da un dato, déjalo vacío: valor '', pagina 0, cita ''.",
    "2. Cada cifra lleva `pagina` (el número de '=== PÁGINA n ===' donde aparece) y `cita` (el fragmento literal, máximo 200 caracteres).",
    "3. Formato de `valor`: montos como decimal sin separadores ni símbolo ('1275000.00'); porcentajes como número ('15'); número de pagos como entero ('24'); fechas 'AAAA-MM-DD'; mes de inicio 'AAAA-MM'; textos tal cual.",
    "4. tipo: 'venta' = contrato o promesa de compraventa de una unidad / plan de pagos de un comprador; 'obra' = contrato con un contratista o proveedor de construcción; 'terreno' = aportación, compra o hipoteca del terreno, o term sheet de capital; 'otro' = cualquier otra cosa.",
    "5. Venta: `pagos` son los pagos individuales (apartado, anticipo/arras, finiquito, escrituración). Si un pago no trae fecha literal, deja `fecha` vacía y pon en `evento` a qué va atado ('firma', 'entrega', 'escritura' u 'otro'); si trae fecha, evento 'ninguno'. `series` son pagos repetidos ('24 pagos iguales de $X el último día hábil de cada mes a partir de diciembre del 2025' → numero '24', montoCada '...', montoTotal si el documento lo dice, primerMes '2025-12', dia 'ultimo_habil'). Usa dia 'ultimo' para 'último día de cada mes' y 'fijo' + diaFijo para 'los días 15' (diaFijo 0 si no aplica). `periodicidad`: cada cuánto se repite la serie según el documento — 'mensual' (cada mes), 'bimestral' (cada dos meses), 'trimestral' (cada tres meses), 'cuatrimestral', 'semestral' o 'anual'; '8 pagos trimestrales a partir de febrero de 2026' → numero '8', periodicidad 'trimestral', primerMes '2026-02'. primerMes es SIEMPRE el mes del primer pago de la serie. No repitas una serie como pagos individuales.",
    "6. Obra: contratista, objeto, monto contratado, anticipo % y retención o fondo de garantía %, fechas de firma, inicio y terminación. `partidaSugerida`: elige el nombre EXACTO de la lista de partidas que mejor le corresponda, o ''.",
    "8. Llena siempre `venta` y `obra`; la que no corresponda al tipo va con valores vacíos y listas vacías.",
    "7. `resumen`: 2 a 4 líneas en español claro de qué es el documento y qué pacta, sin cifras calculadas.",
    ctx.tipoElegido !== "auto" ? `El usuario indicó que el documento es de tipo '${ctx.tipoElegido}'.` : "",
    ctx.unidades.length ? `Unidades del proyecto (para identificar la unidad): ${ctx.unidades.join(", ")}.` : "",
    ctx.partidas.length ? `Partidas del presupuesto: ${ctx.partidas.join(" | ")}.` : "",
    `Esquema JSON de la respuesta: ${JSON.stringify(ESQUEMA_JSON_EXTRACCION)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Una instrucción de sistema + un texto → JSON crudo, con el modelo de
 * extracción. La comparten la lectura de términos (062) y la de la ficha de
 * proyecto (065); quien llama valida la forma, porque es dato externo.
 */
export async function pedirJsonAlModelo(sistema: string, usuario: string): Promise<{ crudo: unknown; modelo: string }> {
  const modelo = modeloExtraccion();
  const respuesta = await llamar({
    model: modelo,
    // `json_object` y el esquema en la instrucción, no `json_schema` estricto:
    // Anthropic rechazó el estricto dos veces (28-oct-2026: demasiadas uniones,
    // y sin ellas "the compiled grammar is too large"). La forma la garantiza
    // quien llama (`validarExtraccion()`, `propuestasDeDocumento()`).
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: sistema },
      { role: "user", content: usuario },
    ],
  });
  // Algunos proveedores envuelven el JSON en ```; se toma del primer { al último }.
  const inicio = respuesta.indexOf("{");
  const fin = respuesta.lastIndexOf("}");
  if (inicio < 0 || fin <= inicio) throw new ModeloNoDisponible("El modelo no devolvió JSON.");
  try {
    return { crudo: JSON.parse(respuesta.slice(inicio, fin + 1)), modelo };
  } catch {
    throw new ModeloNoDisponible("El modelo devolvió un JSON que no se pudo leer.");
  }
}

/** Las páginas con sus marcadores, como las ve el modelo y como las cita. */
export function textoConPaginas(paginas: readonly Pagina[]): string {
  return paginas.map((p) => `=== PÁGINA ${p.pagina} ===\n${p.texto}`).join("\n\n");
}

/** Texto ya transcrito → JSON crudo (se valida con `validarExtraccion`). */
export async function extraerTerminos(
  paginas: readonly Pagina[],
  ctx: ContextoParaElModelo,
): Promise<{ crudo: unknown; modelo: string }> {
  return pedirJsonAlModelo(instruccionDeExtraccion(ctx), textoConPaginas(paginas));
}
