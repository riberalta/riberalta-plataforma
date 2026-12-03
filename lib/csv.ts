import { quitarAcentos } from "./texto.ts";

/**
 * Cómo se escribe un CSV en este producto — extraído el 11-ago-2026, en el code
 * review del task 008.
 *
 * ---------------------------------------------------------------------------
 * Por qué existe este archivo
 * ---------------------------------------------------------------------------
 * Estas tres funciones estaban copiadas, **idénticas carácter por carácter**, en
 * las rutas de exportación del inventario (005), de egresos (007) y de
 * trazabilidad (008). Con dos copias se podía discutir si extraerlas era
 * prematuro; con tres ya es el patrón que este mismo repo documenta como error
 * en `lib/texto.ts`: *dos copias de un rango son dos oportunidades de que una se
 * corrija y la otra no*.
 *
 * Y `texto()` no es formato: **es la defensa contra inyección de fórmulas de
 * Excel** sobre datos que vienen del Excel del cliente. Si un día se amplía el
 * conjunto de caracteres peligrosos —después de un hallazgo, que es cuando pasa—
 * y se amplía en una copia, los otros dos CSV del producto quedan vulnerables en
 * silencio, y ninguna prueba lo nota porque cada ruta probaría la suya.
 *
 * Se prueba con `lib/pruebas-csv.ts`.
 */

/**
 * Un campo de texto: escapado según RFC 4180 y **neutralizado contra fórmulas**.
 *
 * ---------------------------------------------------------------------------
 * Las dos cosas que hace, y por qué el orden importa
 * ---------------------------------------------------------------------------
 * 1. **La neutralización.** Excel, LibreOffice y Google Sheets interpretan como
 *    fórmula toda celda que empiece con `=`, `+`, `-` o `@` —y con tabulador o
 *    retorno de carro, que algunos lectores recortan antes de mirar el primer
 *    carácter—. Una celda `=HYPERLINK("http://…"&A1,"clic")` exfiltra el
 *    contenido de la hoja al abrirse. Aquí los conceptos y los nombres de
 *    tercero salen del Excel del cliente vía ETL, o sea de fuera del sistema, y
 *    este archivo está hecho para volver a abrirse en Excel: las dos mitades del
 *    problema puestas una junto a la otra.
 *
 *    Se antepone una comilla simple, que es lo que esos programas entienden como
 *    "esto es texto".
 *
 * 2. **El escape.** Comillas, comas y saltos de línea obligan a envolver el
 *    campo y a duplicar las comillas de dentro (RFC 4180).
 *
 * El orden no es intercambiable: neutralizar **después** de envolver dejaría la
 * comilla simple dentro de las comillas dobles sin haber protegido nada, porque
 * el primer carácter de la celda seguiría siendo el `=`.
 *
 * ⚠️ **El espacio antes del disparador también cuenta.** Las tres copias
 * anteriores miraban solo el primer carácter literal, así que `" =cmd|'/c
 * calc'!A1"` no disparaba nada — y Excel recorta los espacios iniciales antes de
 * decidir si una celda es fórmula. Lo levantó el code review del task 008. Se
 * rechaza el espacio en vez de recortarlo: recortar cambiaría el dato del
 * cliente, y lo que hay que cambiar es cómo se interpreta, no lo que dice.
 */
export function texto(valor: string | null): string {
  if (valor == null) return "";

  const seguro = /^\s*[=+\-@]|^[\t\r]/.test(valor) ? `'${valor}` : valor;

  if (!/[",\n\r]/.test(seguro)) return seguro;
  return `"${seguro.replaceAll('"', '""')}"`;
}

/**
 * Un número tal como está guardado: **el CSV existe para volver a sumarlo**.
 *
 * Sin separador de miles, sin símbolo de moneda y sin redondear. Lo que la
 * pantalla formatea para leerse, aquí se entrega para calcularse; darle formato
 * lo convertiría en texto para Excel y la contadora tendría que limpiarlo antes
 * de poder usarlo.
 *
 * `null` sale como celda vacía y no como cero, por la misma razón de siempre:
 * "no hay dato" y "vale cero" son afirmaciones distintas.
 */
export function numero(valor: number | null): string {
  return valor == null ? "" : String(valor);
}

/** El nombre del proyecto, apto para nombre de archivo en cualquier sistema. */
export function paraNombreDeArchivo(nombre: string): string {
  return quitarAcentos(nombre)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
