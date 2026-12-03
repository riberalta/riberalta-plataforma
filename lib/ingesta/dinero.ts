/**
 * Sumar cadenas decimales sin pasar por `number` — regla 2 del proyecto,
 * aplicada al lado de TypeScript de la ingesta (task 022).
 *
 * `decimalDeCelda()` de `libro.ts` ya evita que una celda se convierta en
 * `number` al leerla. Esto es su complemento: sumar varias de esas cadenas
 * sin que la suma misma reintroduzca el problema — `0.1 + 0.2` en punto
 * flotante no es `0.3`, y una fila de dinero no se sostiene si la suma de sus
 * partes no es exacta.
 *
 * Trabaja en centavos enteros (`BigInt`), no en `Decimal` — TypeScript no
 * tiene una librería de precisión arbitraria en el runtime, y para cifras de
 * dos decimales los centavos enteros son exactos y más baratos que traer una
 * dependencia nueva para esto.
 */

// `BigInt(0)` y no `0n`: el `target` de `tsconfig.json` es ES2017, y TypeScript
// rechaza la sintaxis de literal `n` por debajo de ES2020 aunque el runtime
// (Node, en Vercel) soporte `BigInt` de sobra. Es una restricción del
// compilador, no del entorno — la función sigue siendo BigInt de verdad.
const CERO = BigInt(0);

/** Asume dos decimales, como todas las columnas `numeric(18,2)` del esquema. */
export function sumarDecimales(valores: readonly string[]): string {
  let centavos = CERO;
  for (const valor of valores) {
    centavos += aCentavos(valor);
  }
  return deCentavos(centavos);
}

/**
 * `a - b`, exacto, con la escala que traiga la columna (2 para dinero, 4 para
 * `margen_pct` de `v_pyl`). Revisión pre-entrega (task 034, 7-sep-2026): el
 * panel de impacto restaba ANTES y DESPUÉS en el navegador como `number`
 * — la única resta de dinero en TypeScript del producto que llegaba a
 * pantalla. Ahora se hace aquí, en enteros, del lado del servidor.
 *
 * Devuelve `null` si alguno de los dos falta: la ausencia de un dato no es
 * cero (misma regla que `numeroONull()`).
 */
export function restarDecimales(
  a: string | null | undefined,
  b: string | null | undefined,
  escala = 2,
): string | null {
  if (a == null || b == null) return null;
  return deEnteros(aEnteros(a, escala) - aEnteros(b, escala), escala);
}

function aCentavos(valor: string): bigint {
  return aEnteros(valor, 2);
}

function deCentavos(centavos: bigint): string {
  return deEnteros(centavos, 2);
}

/**
 * Trunca —no redondea— lo que exceda la escala. Los valores que llegan aquí
 * ya vienen con la escala de su columna (`decimalDeCelda()` redondea a 2 al
 * leer; `montoValido()` rechaza más de 2 al corregir; Postgres devuelve
 * `numeric(18,2)`/`numeric(7,4)` con su escala exacta), así que no debería
 * haber nada que truncar. Si lo hay, es que alguien coló más precisión de la
 * que la columna admite, y el lugar de rechazarlo es la frontera, no aquí.
 */
function aEnteros(valor: string, escala: number): bigint {
  const negativo = valor.startsWith("-");
  const sinSigno = negativo ? valor.slice(1) : valor;
  const [entero, decimales = ""] = sinSigno.split(".");
  const fraccion = (decimales + "0".repeat(escala)).slice(0, escala);
  const factor = BigInt(10) ** BigInt(escala);
  const enteros = BigInt(entero || "0") * factor + BigInt(fraccion || "0");
  return negativo ? -enteros : enteros;
}

function deEnteros(enteros: bigint, escala: number): string {
  const negativo = enteros < CERO;
  const abs = negativo ? -enteros : enteros;
  if (escala === 0) return `${negativo ? "-" : ""}${abs.toString()}`;
  const texto = abs.toString().padStart(escala + 1, "0");
  const resultado = `${texto.slice(0, -escala)}.${texto.slice(-escala)}`;
  return negativo ? `-${resultado}` : resultado;
}
