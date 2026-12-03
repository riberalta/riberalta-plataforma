import "server-only";

import XLSX from "xlsx";

// FORMATOS/Formato/formatoDe() viven en su propio módulo, sin `server-only`,
// desde el task 022 Fase B — lo necesita también el formulario de carga, del
// lado del cliente. Se reexportan aquí para que nada que ya importe de este
// archivo tenga que cambiar. Ver `formato.ts` para el porqué.
import { FORMATOS, formatoDe, type Formato } from "./formato.ts";
export { FORMATOS, formatoDe, type Formato };

/**
 * La frontera de formato de la ingesta — task 009, Fase 2.
 *
 * ---------------------------------------------------------------------------
 * QUÉ HACE, Y POR QUÉ ES UNA FRONTERA Y NO UNA UTILIDAD
 * ---------------------------------------------------------------------------
 * Recibe los bytes de un archivo y su nombre, y devuelve hojas → filas → celdas.
 * **De aquí para adentro, nada del extractor sabe de qué formato vino.** Esa es
 * toda la idea: soportar un formato más tiene que ser un `case` en este archivo,
 * no un cambio en el intérprete del perfil, que es la regla 8 del proyecto
 * aplicada al lector.
 *
 * ---------------------------------------------------------------------------
 * Por qué SheetJS, medido el 12-ago-2026 contra archivos reales del cliente
 * ---------------------------------------------------------------------------
 * |                | `.xlsx`  | `.xlsb`             | `.xls`   |
 * |----------------|----------|---------------------|----------|
 * | SheetJS 0.20.3 | 9 hojas  | 9 hojas             | 2 hojas  |
 * | ExcelJS 4.4.0  | ✅        | **0 hojas, sin lanzar** | lanza |
 *
 * ExcelJS no se descartó por no soportar `.xlsb`, sino **por cómo no lo
 * soporta**: devuelve un libro vacío y no falla. Eso, dentro de una corrida, es
 * una carga que termina "bien" con cero renglones.
 *
 * La versión de SheetJS está vendorizada en `vendor/`, y ahí está escrito por
 * qué. En corto: la de npm lleva abandonada desde 2022 con una advisory **high
 * sin arreglo** de prototype pollution **al parsear archivos**, que es
 * exactamente lo que hace este módulo con archivos que sube el cliente.
 *
 * ---------------------------------------------------------------------------
 * 🚨 LO QUE ESTE MÓDULO NO HACE: convertir dinero
 * ---------------------------------------------------------------------------
 * Devuelve las celdas **crudas**, y los números como los da la librería. Quien
 * necesite un monto usa `decimalDeCelda()`, que devuelve **cadena**.
 *
 * No es purismo. El mismo libro en `.xlsx` y en `.xlsb`, ya alineado, da **43
 * celdas con double distinto de 5,152 numéricas** —`2548271.18` contra
 * `2548271.1799999997`— porque `.xlsx` guarda el número como texto decimal en el
 * XML y `.xlsb` guarda el double binario de Excel. Un `String(celda)` escribiría
 * la segunda forma en la base. La diferencia es de millonésimas de peso y no
 * mueve la compuerta, pero es la diferencia entre un CSV que dice
 * `$2,548,271.18` y uno que dice `2548271.1799999997`, que ya pasó una vez en
 * este proyecto.
 *
 * (Una medición previa dijo "3,317 de 16,490". Estaba inflada: comparaba las
 * dos hojas **desalineadas**, antes de anclar el rango en A1. Las 43 son las
 * que de verdad difieren.)
 */

/** Una celda tal como la entrega la librería, sin interpretar. */
export type Celda = string | number | boolean | Date | null;

export type Hoja = {
  readonly nombre: string;
  /** Filas de la hoja, ya recortadas de las vacías del final. */
  readonly filas: readonly (readonly Celda[])[];
};

export type Libro = {
  readonly formato: Formato;
  readonly hojas: readonly Hoja[];
};

export class FormatoNoSoportado extends Error {}
export class LibroIlegible extends Error {}

/**
 * Abre el archivo y lo normaliza a hojas → filas → celdas.
 *
 * Lanza `FormatoNoSoportado` si la extensión no está en la lista blanca, y
 * `LibroIlegible` si la librería no pudo con el contenido. **Las dos son
 * distintas y quien llame las trata distinto:** la primera es un archivo que no
 * debimos aceptar, la segunda es un archivo corrupto o que no es lo que dice ser.
 */
export function leerLibro(bytes: Uint8Array, nombreArchivo: string): Libro {
  const formato = formatoDe(nombreArchivo);
  if (!formato) {
    throw new FormatoNoSoportado(
      `"${nombreArchivo}" no es ninguno de los formatos que se aceptan: ` +
        `${FORMATOS.join(", ")}.`,
    );
  }

  verificarFirmaBinaria(bytes, formato, nombreArchivo);

  let wb;
  try {
    wb = XLSX.read(bytes, {
      type: "buffer",
      // Las fechas llegan como `Date` y no como el serial de Excel. Sin esto,
      // una fecha es un número —45105— y la trampa de confundirla con un monto
      // deja de ser hipotética: el perfil de Ahuehuetes ya emite la duda
      // `tipo_de_venta_contaminado` por exactamente eso.
      cellDates: true,
      // No se piden ni fórmulas ni estilos: lo que importa es el valor que
      // Excel tenía guardado, y todo lo demás es superficie de ataque y memoria.
      cellFormula: false,
      cellStyles: false,
      cellHTML: false,
    });
  } catch (causa) {
    throw new LibroIlegible(
      `No se pudo abrir "${nombreArchivo}" como ${formato}: ` +
        `${causa instanceof Error ? causa.message : String(causa)}`,
    );
  }

  // 🚨 Cero hojas es ilegible, no un libro vacío.
  //
  // Es literalmente el modo de falla por el que ExcelJS quedó fuera. Si algún
  // día se cambia de librería o de versión, esta línea es lo que impide que
  // "cero hojas" se convierta en una corrida exitosa de cero renglones.
  if (wb.SheetNames.length === 0) {
    throw new LibroIlegible(
      `"${nombreArchivo}" se abrió como ${formato} pero no tiene ni una hoja. ` +
        `Es un archivo corrupto o que no es lo que su extensión dice.`,
    );
  }

  return {
    formato,
    hojas: wb.SheetNames.map((nombre) => ({
      nombre,
      filas: recortarVacias(filasDesdeA1(wb.Sheets[nombre]!)),
    })),
  };
}

/**
 * Que el contenido sea lo que la extensión promete.
 *
 * ---------------------------------------------------------------------------
 * 🚨 POR QUÉ LA LISTA BLANCA DE EXTENSIONES NO BASTA
 * ---------------------------------------------------------------------------
 * Medido el 12-ago-2026: **SheetJS husmea el contenido y no respeta la
 * extensión.** Un archivo con el texto `"esto no es un libro de Excel"` guardado
 * como `.xlsx` **se abre sin lanzar nada** — lo interpreta como texto delimitado
 * y devuelve una hoja con una fila. La primera versión de este módulo asumía que
 * la librería iba a fallar, y la prueba lo desmintió.
 *
 * Eso importa por dos razones distintas:
 *
 * - **Seguridad.** Aceptamos archivos que sube el cliente. Que la extensión
 *   diga `.xlsx` y el contenido sea otra cosa es el caso normal de un archivo
 *   malicioso, no el raro. La versión de SheetJS de npm arrastra una advisory
 *   **high de prototype pollution al parsear**; la vendorizada la corrige, pero
 *   no darle de comer lo que no debe sigue siendo la primera defensa.
 * - **Confianza.** Un `.csv` renombrado a `.xlsx` se abriría "bien" y produciría
 *   una corrida con renglones inventados a partir de basura. Es peor que
 *   rechazarlo: es importar en silencio, que es justo lo que este task promete
 *   no hacer.
 *
 * Las firmas son las de los contenedores, no las de Excel:
 *   - `.xlsx` y `.xlsb` son ZIP  → `50 4B` (`PK`)
 *   - `.xls` es OLE2 compound    → `D0 CF 11 E0 A1 B1 1A E1`
 *   - `.csv` es texto y no tiene firma; lo único que se le exige es **no ser**
 *     un ZIP ni un OLE2, o sea no ser un binario que miente sobre su nombre.
 */
function verificarFirmaBinaria(
  bytes: Uint8Array,
  formato: Formato,
  nombreArchivo: string,
): void {
  const empiezaCon = (firma: readonly number[]) =>
    bytes.length >= firma.length && firma.every((b, i) => bytes[i] === b);

  const ZIP = [0x50, 0x4b] as const;
  const OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;

  const miente = (esperado: string) =>
    new LibroIlegible(
      `"${nombreArchivo}" dice ser ${formato} pero su contenido no lo es: ` +
        `se esperaba ${esperado}. Un archivo renombrado no se importa a medias.`,
    );

  switch (formato) {
    case "xlsx":
    case "xlsb":
      if (!empiezaCon(ZIP)) throw miente("un ZIP (los dos formatos lo son)");
      return;
    case "xls":
      if (!empiezaCon(OLE2)) throw miente("un contenedor OLE2");
      return;
    case "csv":
      // Un CSV no tiene firma que exigir, pero sí una que prohibir.
      if (empiezaCon(ZIP) || empiezaCon(OLE2)) {
        throw new LibroIlegible(
          `"${nombreArchivo}" dice ser csv y es un binario de Excel. ` +
            `Renómbralo a su extensión real y vuelve a subirlo.`,
        );
      }
      return;
  }
}

/**
 * Las filas de una hoja, **ancladas siempre en A1**.
 *
 * ---------------------------------------------------------------------------
 * 🚨 POR QUÉ EXISTE, Y POR QUÉ NO ES UN DETALLE
 * ---------------------------------------------------------------------------
 * `sheet_to_json(hoja, { header: 1 })` devuelve las filas **relativas al rango
 * usado de la hoja (`!ref`)**, no a la hoja. Y el rango no empieza en A1 tan
 * seguido como uno creería. Medido el 12-ago-2026 sobre el consolidado de
 * Ahuehuetes:
 *
 *     hoja                          .xlsx        .xlsb
 *     P&L                           B1:H49       B1:H49      ← empieza en la B
 *     Conglomerado de Gastos (2)    A3:T309      A1:T309     ← y en la fila 3
 *
 * Sin anclar, eso produce **dos defectos, y el segundo es el grave**:
 *
 * 1. El mismo libro en dos formatos desalinea: 307 filas contra 309, y a partir
 *    de ahí toda comparación entre formatos compara celdas que no se
 *    corresponden.
 *
 * 2. **`fuente_ref` apuntaría a la fila equivocada.** La regla 3 del proyecto
 *    exige que todo hecho financiero guarde su hoja y su fila de origen, porque
 *    la pregunta *"¿de dónde sacaste ese número?"* tiene que tener respuesta
 *    exacta. Con las filas relativas al rango, un gasto del `Conglomerado`
 *    diría "fila 5" cuando en el archivo del cliente está en la 7. Nadie lo
 *    notaría hasta que la contadora abriera su Excel a comprobar, y entonces la
 *    trazabilidad —que es el argumento de venta del producto— quedaría
 *    desmentida delante de ella.
 *
 * Anclando en A1, el contrato de este módulo es simple y verificable:
 * **`filas[i][j]` es la celda de la fila `i+1`, columna `j+1` del archivo.**
 */
function filasDesdeA1(hoja: XLSX.WorkSheet): Celda[][] {
  const ref = hoja["!ref"];
  // Una hoja sin rango está genuinamente vacía. No es un error: un libro puede
  // traer una hoja en blanco y eso no invalida las demás.
  if (!ref) return [];

  const rango = XLSX.utils.decode_range(ref);

  return XLSX.utils.sheet_to_json<Celda[]>(hoja, {
    header: 1,
    defval: null,
    raw: true,
    blankrows: true,
    // El final se conserva tal cual; lo que se fuerza es el ORIGEN.
    range: { s: { r: 0, c: 0 }, e: rango.e },
  });
}

/**
 * Quita las filas vacías del final.
 *
 * 🚨 **No es cosmético: sin esto, el mismo contenido da conteos distintos según
 * el formato.** Medido el 12-ago-2026 con el consolidado de Ahuehuetes:
 *
 *     BD_Egresos    543 filas en .xlsx   ·   584 en .xlsb
 *     BD_Ingresos   288 filas en .xlsx   ·   302 en .xlsb
 *
 * Las de más están vacías —las sumas cuadran al centavo por los dos caminos—
 * pero vienen dentro del rango usado que guardó Excel. Si `renglones_leidos`
 * las contara, la misma información daría dos cifras según cómo el cliente
 * guardó su archivo, y la prueba de regresión de la Fase 4 fallaría comparando
 * dos cargas correctas.
 *
 * Solo se recortan las **del final**. Una fila vacía en medio se conserva:
 * puede ser un separador que el perfil necesite ver, y sobre todo **correr los
 * índices rompería `fuente_ref`**, que guarda la fila de origen y es la
 * respuesta a "¿de dónde sacaste ese número?" (regla 3 del proyecto).
 */
function recortarVacias(filas: Celda[][]): Celda[][] {
  let fin = filas.length;
  while (fin > 0 && esVacia(filas[fin - 1])) fin--;
  return filas.slice(0, fin);
}

function esVacia(fila: Celda[] | undefined): boolean {
  if (!fila) return true;
  // `.every()` sobre un arreglo vacío es `true`, que aquí es lo correcto —una
  // fila sin celdas está vacía— pero se deja dicho porque en este proyecto esa
  // misma expresión ya produjo un bug al usarse sin cota inferior.
  return fila.every((c) => c === null || c === "" || c === undefined);
}

/**
 * Una celda de dinero, como **cadena decimal** con la escala pedida.
 *
 * 🚨 **Es el único camino permitido de una celda a un monto.** La regla 1 del
 * proyecto dice que ninguna cifra financiera la genera un modelo; ésta es su
 * hermana para el lector: **ninguna cifra financiera sale de este módulo como
 * `number`.**
 *
 * `toFixed(escala)` redondea el double a la escala del destino
 * —`numeric(18,2)`— y con eso las millonésimas que separan a `.xlsx` de `.xlsb`
 * desaparecen antes de tocar nada: los dos formatos dan la misma cadena. Está
 * verificado en `pruebas:libro` celda por celda sobre las 3,317 que difieren.
 *
 * Devuelve `null` si la celda no es un número. **No intenta interpretar
 * cadenas**: un `"1,234.00"` con coma de miles es un problema del perfil, no del
 * lector, y adivinar aquí sería exactamente el "nunca se adivina una columna"
 * que este task defiende.
 */
export function decimalDeCelda(celda: Celda, escala = 2): string | null {
  if (typeof celda !== "number" || !Number.isFinite(celda)) return null;
  return celda.toFixed(escala);
}
