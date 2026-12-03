import { normalizar, respaldada, type IndiceDeCifras } from "../documentos-libres/candado-cifras.ts";
import {
  CAMPOS_FICHA,
  claseParaCandado,
  definicionDe,
  normalizarValor,
  seRespaldaContraElTexto,
  type CampoFicha,
} from "./ficha.ts";

function plano(texto: string): string {
  return normalizar(texto).replace(/[^a-z0-9]/g, "");
}

/** Palabras que tienen que ir pegadas a un entero para que cuente como respaldo. */
const CONTEXTO_DE_ENTERO: Readonly<Record<string, readonly string[]>> = {
  niveles: ["niveles", "nivel", "pisos", "piso", "plantas"],
  numero_unidades: [
    "unidades", "departamentos", "deptos", "dptos", "viviendas", "casas", "lotes", "locales", "oficinas",
    "residencias", "townhouses", "villas", "cuartos", "habitaciones", "llaves",
  ],
};

/** Un texto más corto que esto ("Mex", "CDMX") aparece en casi cualquier documento. */
const MIN_TEXTO_RESPALDADO = 4;

/** ¿La cita está, tal cual (sin acentos ni signos), en el documento? */
export function citaEnDocumento(cita: string | null, indice: IndiceDeCifras): boolean {
  if (!cita) return false;
  const p = plano(cita);
  return p.length >= MIN_TEXTO_RESPALDADO && indice.plano.includes(p);
}

/**
 * El candado de un valor de ficha contra su documento — lo usan la propuesta
 * (para marcar dudas) y `aplicarLecturaDeFicha` (para decidir si se guarda
 * con origen `documento`). Review del 065:
 *   - un entero (`niveles`, `numero_unidades`) tiene que ir pegado a su
 *     palabra ("12 niveles", "niveles: 12"): un "12" suelto puede ser una
 *     página o un plazo;
 *   - un texto corto no se respalda por aparecer en cualquier parte;
 *   - lo que no se puede comparar palabra por palabra (`socios`, `notas`,
 *     `forma_adquisicion`) solo cuenta con una cita que sí esté en el texto.
 */
export function valorRespaldado(campo: string, valor: string, cita: string | null, indice: IndiceDeCifras): boolean {
  const definicion = definicionDe(campo);
  if (!definicion) return false;
  if (!seRespaldaContraElTexto(campo)) return citaEnDocumento(cita, indice);
  if (definicion.tipo === "entero") {
    const palabras = CONTEXTO_DE_ENTERO[campo];
    if (!palabras) return respaldada("monto", valor, indice);
    return palabras.some((w) => indice.plano.includes(`${valor}${w}`) || indice.plano.includes(`${w}${valor}`));
  }
  if (definicion.tipo === "texto") {
    return plano(valor).length >= MIN_TEXTO_RESPALDADO && respaldada("texto", valor, indice);
  }
  return respaldada(claseParaCandado(definicion.tipo), valor, indice);
}

/**
 * Lo que el modelo propone para la ficha, y el candado — task 065 §3.2/§3.3.
 * Lógica pura: la respuesta del modelo es dato externo (`unknown`) hasta que
 * pasa por aquí.
 *
 * Regla 1 del 062, igual aquí: **el modelo transcribe, no calcula.** Si dice
 * que el terreno mide 2,450 m², "2450" tiene que estar en el texto del
 * documento; si no está, la propuesta llega marcada como duda y no se
 * preselecciona.
 */

export type PropuestaDeCampo = {
  readonly campo: CampoFicha;
  readonly valor: string;
  readonly documentoId: string;
  readonly nombreArchivo: string;
  readonly pagina: number | null;
  readonly cita: string | null;
  /** `true` = el valor aparece en el texto del documento (o el campo no se compara). */
  readonly respaldada: boolean;
  readonly duda: string | null;
};

export type DocumentoLeido = {
  readonly documentoId: string;
  readonly nombreArchivo: string;
  readonly indice: IndiceDeCifras;
};

type Objeto = Record<string, unknown>;

function texto(valor: unknown): string | null {
  if (typeof valor === "number" && Number.isFinite(valor)) return String(valor);
  if (typeof valor !== "string") return null;
  const t = valor.trim();
  return t === "" ? null : t;
}

/**
 * `{ resumen, campos: { superficie_terreno_m2: { valor, pagina, cita }, … } }`
 * de UN documento → propuestas válidas. Lo que no es un campo de la ficha, o
 * viene vacío, se ignora: "el documento no lo dice" no es un error.
 */
export function propuestasDeDocumento(
  crudo: unknown,
  documento: DocumentoLeido,
): { resumen: string; propuestas: PropuestaDeCampo[] } {
  const o = (crudo && typeof crudo === "object" && !Array.isArray(crudo) ? crudo : {}) as Objeto;
  const campos = (o.campos && typeof o.campos === "object" && !Array.isArray(o.campos) ? o.campos : {}) as Objeto;
  const resumen = (texto(o.resumen) ?? "").slice(0, 1200);

  const propuestas: PropuestaDeCampo[] = [];
  for (const definicion of CAMPOS_FICHA) {
    const entrada = campos[definicion.campo];
    if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) continue;
    const e = entrada as Objeto;
    const valorCrudo = texto(e.valor);
    if (valorCrudo === null) continue;

    const normalizado = normalizarValor(definicion.campo, valorCrudo);
    const pagina = typeof e.pagina === "number" && Number.isInteger(e.pagina) && e.pagina >= 1 ? e.pagina : null;
    const cita = texto(e.cita)?.slice(0, 400) ?? null;

    if (!normalizado.ok) {
      // Un valor que no se puede guardar ("dos mil m²", "Q3 2027") no se
      // inventa en forma válida: se muestra como duda, para que lo escriba
      // la persona.
      propuestas.push({
        campo: definicion.campo,
        valor: valorCrudo.slice(0, 200),
        documentoId: documento.documentoId,
        nombreArchivo: documento.nombreArchivo,
        pagina,
        cita,
        respaldada: false,
        duda: "El valor no tiene el formato del campo; escríbelo a mano.",
      });
      continue;
    }

    const ok = valorRespaldado(definicion.campo, normalizado.valor, cita, documento.indice);
    propuestas.push({
      campo: definicion.campo,
      valor: normalizado.valor,
      documentoId: documento.documentoId,
      nombreArchivo: documento.nombreArchivo,
      pagina,
      cita,
      respaldada: ok,
      duda: ok
        ? null
        : seRespaldaContraElTexto(definicion.campo)
          ? "Este valor no aparece tal cual en el documento. Revísalo contra la cita antes de usarlo."
          : "La cita no aparece tal cual en el documento. Revísala antes de usar este dato.",
    });
  }
  return { resumen, propuestas };
}

export type FilaDeComparacion = {
  readonly campo: CampoFicha;
  readonly etiqueta: string;
  readonly actual: string | null;
  readonly opciones: readonly PropuestaDeCampo[];
  /** La propuesta que va marcada por omisión, o `null` si no se sugiere cambio. */
  readonly sugerida: PropuestaDeCampo | null;
  /** Dos documentos dicen cosas distintas para el mismo campo. */
  readonly conflicto: boolean;
};

/**
 * Junta las propuestas de varios documentos contra la ficha vigente: lo que
 * la pantalla muestra como "antes → después" (§3.5).
 *
 * Se sugiere marcar un cambio solo si hay UNA lectura respaldada, distinta de
 * lo que ya hay. Si dos documentos no coinciden, no se elige por la persona.
 */
export function compararConFicha(
  propuestas: readonly PropuestaDeCampo[],
  vigente: ReadonlyMap<string, string | null>,
): FilaDeComparacion[] {
  const filas: FilaDeComparacion[] = [];
  for (const definicion of CAMPOS_FICHA) {
    const opciones = propuestas.filter((p) => p.campo === definicion.campo);
    if (opciones.length === 0) continue;
    const actual = vigente.get(definicion.campo) ?? null;
    const distintos = new Set(opciones.map((p) => p.valor));
    const conflicto = distintos.size > 1;
    const respaldadas = opciones.filter((p) => p.respaldada);
    const candidata = !conflicto && respaldadas.length > 0 ? respaldadas[0]! : null;
    filas.push({
      campo: definicion.campo,
      etiqueta: definicionDe(definicion.campo)!.etiqueta,
      actual,
      opciones,
      sugerida: candidata && candidata.valor !== actual ? candidata : null,
      conflicto,
    });
  }
  return filas;
}

/** Instrucción y esquema para el modelo. Vive aquí para que las pruebas vean lo mismo que el modelo. */
export function instruccionDeFicha(nombreProyecto: string): string {
  const lista = CAMPOS_FICHA.map((c) => `- ${c.campo}: ${c.pista}${"unidad" in c ? ` (${c.unidad})` : ""}`).join("\n");
  return [
    "Eres el lector de documentos de una plataforma de desarrollos inmobiliarios en México.",
    `El documento es del proyecto "${nombreProyecto}" (proforma, presentación de inversionistas, term sheet, notas, ficha técnica o similar).`,
    "Devuelve SOLO un JSON con la forma {\"resumen\": string, \"campos\": { <campo>: {\"valor\": string, \"pagina\": entero, \"cita\": string } } }.",
    "Reglas:",
    "1. TRANSCRIBE, NO CALCULES. Copia el valor tal como el documento lo dice. Nunca sumes, multipliques, dividas, conviertas unidades ni redondees. Si el documento no da un dato, NO incluyas ese campo.",
    "2. Un margen, un precio por m² o un total que no está escrito no se infiere a partir de otras cifras.",
    "3. Formato de `valor`: montos y superficies como número sin separadores ni símbolos ('1275000.00', '2450.5'); porcentajes como número ('22'); enteros como entero; fechas 'AAAA-MM-DD' (si solo dice mes y año, no incluyas la fecha); textos tal cual.",
    "4. `pagina` es el número de '=== PÁGINA n ===' donde aparece; `cita` es el fragmento literal, máximo 200 caracteres.",
    "5. forma_adquisicion: solo 'compra', 'aportacion', 'coinversion' u 'otro'.",
    "6. `resumen`: 2 a 4 líneas en español claro de qué es el documento, sin cifras calculadas.",
    "Campos posibles:",
    lista,
  ].join("\n");
}
