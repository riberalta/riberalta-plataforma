/**
 * Candado de la regla 1 en código (task 048): ninguna cifra que el asistente
 * muestre puede no haber salido de una herramienta.
 *
 * El `system prompt` ya lo pide, pero un prompt es una sugerencia. Con DeepSeek
 * apareció una respuesta que escribió "valor total $172,800,000.00" antes de
 * llamar a ninguna herramienta (el real era $183,795,000.00). Esto lo agarra
 * de forma determinista: se extraen los montos del texto y se buscan entre los
 * números que devolvieron las herramientas en esta conversación.
 *
 * Qué cuenta como "cifra": números con separador de miles (`1,234`), con
 * decimales (`0.24`, `83,480,000.00`) o en millones (`$183 M`, `183.8
 * millones`), con o sin `$` o signo. Los enteros sueltos sin separador (`8
 * vendidas`, `12 unidades`, `2026`) no se revisan: son conteos y años.
 *
 * Límites conocidos (review del task 048): cifras escritas en palabras
 * ("ciento ochenta millones") y la atribución (una cifra real puesta en el
 * campo equivocado) no se detectan; el respaldo es por valor, no por campo.
 *
 * Puro, sin dependencias: lo prueba `lib/pruebas-verificar-cifras.ts`.
 */

// La alternativa de millones va primero: si no, "116.545 millones" se leería como 116.545.
const CIFRA = /-?\$?-?\d+(?:\.\d+)?\s?(?:millones|mdp|M\b)|-?\$?-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\$?-?\d+\.\d+/g;
/** Una cifra positiva en el texto puede citar un negativo de la herramienta solo con contexto de salida. */
const CONTEXTO_DE_SALIDA = /(devoluci|devolvi|egres|pag|salid|retir|negativ|menos|p[eé]rdida|descuento)/i;

/** "$-1,234.50" → "-1234.50"; "0.2400" → "0.24" — la forma canónica para comparar. */
function canonica(valor: number): string {
  return Number.isFinite(valor) ? valor.toFixed(2) : "";
}

function aNumero(texto: string): number {
  const negativo = texto.includes("-");
  const enMillones = /millones|mdp|M\b/.test(texto);
  const limpio = texto.replace(/[$,\-]|millones|mdp|M\b/g, "").trim();
  const n = Number.parseFloat(limpio) * (enMillones ? 1_000_000 : 1);
  return negativo ? -n : n;
}

/** Las cifras del texto, en forma canónica. */
export function cifrasDelTexto(texto: string): string[] {
  return (texto.match(CIFRA) ?? []).map((c) => canonica(aNumero(c))).filter(Boolean);
}

/**
 * Todos los números de los resultados de herramientas (JSON), en forma
 * canónica — números y textos numéricos (`"183795000.000000"`), a cualquier
 * profundidad, con su signo.
 */
export function respaldoDeResultados(resultadosJson: readonly string[]): Set<string> {
  const respaldo = new Set<string>();
  // Con signo: "utilidad de $629,000" NO queda respaldada por un -629000.
  // El valor absoluto se acepta aparte, solo con contexto (`cifrasSinRespaldo`).
  const agregar = (n: number) => {
    if (!Number.isFinite(n)) return;
    respaldo.add(canonica(n));
  };
  const recorrer = (v: unknown): void => {
    if (typeof v === "number") agregar(v);
    else if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) agregar(Number(v));
    else if (Array.isArray(v)) v.forEach(recorrer);
    else if (v && typeof v === "object") Object.values(v).forEach(recorrer);
  };
  for (const json of resultadosJson) {
    try {
      recorrer(JSON.parse(json));
    } catch {
      // Un resultado que no es JSON (mensaje de error de herramienta) no respalda nada.
    }
  }
  return respaldo;
}

/** Lo que devolvió una herramienta, y si su resultado puede respaldar cifras. */
export type ResultadoDeHerramienta = { resultado: string; sinRespaldoDeCifras?: boolean };

/**
 * Como `respaldoDeResultados`, pero deja fuera los resultados de herramientas
 * marcadas `sinRespaldoDeCifras` (p. ej. `ubicacion_de_unidad`): lo que traen no
 * son cifras financieras y no debe poder respaldar un monto.
 */
export function respaldoDeLlamadas(llamadas: readonly ResultadoDeHerramienta[]): Set<string> {
  return respaldoDeResultados(llamadas.filter((l) => !l.sinRespaldoDeCifras).map((l) => l.resultado));
}

/** Las cifras que el usuario (o una respuesta ya verificada) escribió: repetirlas no es inventarlas. */
export function respaldoDeTextos(textos: readonly string[]): Set<string> {
  return new Set(textos.flatMap(cifrasDelTexto));
}

/**
 * Las cifras del texto que no aparecen en ningún resultado de herramienta.
 * Un positivo que solo existe como negativo en la herramienta pasa si las
 * palabras de antes lo presentan como salida ("devolución de 629,000.00").
 */
export function cifrasSinRespaldo(texto: string, respaldo: ReadonlySet<string>): string[] {
  const faltantes = new Set<string>();
  for (const m of texto.matchAll(CIFRA)) {
    const c = canonica(aNumero(m[0]));
    if (!c || respaldo.has(c)) continue;
    const comoSalida = !c.startsWith("-") && respaldo.has(`-${c}`);
    const antes = texto.slice(Math.max(0, (m.index ?? 0) - 40), m.index ?? 0);
    if (comoSalida && CONTEXTO_DE_SALIDA.test(antes)) continue;
    faltantes.add(c);
  }
  return [...faltantes];
}
