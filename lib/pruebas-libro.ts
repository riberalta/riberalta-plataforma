import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  decimalDeCelda,
  formatoDe,
  FormatoNoSoportado,
  leerLibro,
  LibroIlegible,
  type Celda,
} from "./ingesta/libro.ts";

/**
 * Pruebas de la frontera de formato de la ingesta — task 009, Fase 2.
 *
 *   npm run pruebas:libro
 *
 * ---------------------------------------------------------------------------
 * Qué se está protegiendo
 * ---------------------------------------------------------------------------
 * Que la contadora pueda subir su archivo **como lo tiene**, que es lo que se
 * vendió. Hoy eso significa `.xlsx`, `.xlsb`, `.xls` y `.csv`, y significa que
 * el formato no puede cambiar ni un centavo de lo que se importa.
 *
 * ---------------------------------------------------------------------------
 * 🚨 Las dos aserciones que de verdad importan, y por qué existen
 * ---------------------------------------------------------------------------
 * Salen de haber comparado el consolidado de Ahuehuetes en `.xlsx` y en `.xlsb`
 * —el mismo libro, dos formatos— celda por celda, el 12-ago-2026:
 *
 * 1. **43 de 5,152 celdas numéricas dan doubles distintos.** `2548271.18` contra
 *    `2548271.1799999997`, porque `.xlsx` guarda el número como texto decimal en
 *    el XML y `.xlsb` guarda el double binario de Excel. La prueba exige que
 *    `decimalDeCelda()` devuelva **la misma cadena** por los dos caminos.
 *
 * 2. **Los conteos de filas difieren:** el rango usado de `BD_Egresos` llega a
 *    la 544 en `.xlsx` y a la 585 en `.xlsb`. Las de más están vacías, pero
 *    vienen dentro del rango que guardó Excel. La prueba exige que después de
 *    recortar, **los dos formatos den el mismo número de filas** — si no,
 *    `renglones_leidos` dependería de cómo el cliente guardó su archivo.
 *
 * ⚠️ Y las dos aserciones nacieron fallando, que es como se supo que servían.
 * La primera versión comparaba las hojas **desalineadas** —`sheet_to_json`
 * devuelve las filas relativas al rango, y `Conglomerado de Gastos (2)` empieza
 * en `A3` en el `.xlsx` y en `A1` en el `.xlsb`— y reportaba 1,073 celdas
 * distintas que no lo eran. El desalineamiento se arregló en `libro.ts`
 * anclando en A1; sin estas dos aserciones se habría ido a producción **y con
 * él, `fuente_ref` apuntando a la fila equivocada.**
 *
 * ---------------------------------------------------------------------------
 * ⚠️ Los archivos del cliente NO están en el repo (regla 7)
 * ---------------------------------------------------------------------------
 * Las dos aserciones de arriba necesitan archivos reales, y esos archivos llevan
 * PII. Viven en `~/Downloads` de la máquina de Alex. Si no están, la prueba
 * **corre lo que puede y dice en voz alta qué se saltó** — nunca da verde
 * callándose que midió la mitad.
 */

let fallas = 0;
let saltadas = 0;

function afirmar(descripcion: string, condicion: boolean, detalle = ""): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
  if (detalle) console.log(`      ${detalle}`);
}

function igual(descripcion: string, esperado: unknown, obtenido: unknown): void {
  afirmar(
    descripcion,
    JSON.stringify(esperado) === JSON.stringify(obtenido),
    `esperado ${JSON.stringify(esperado)}, obtenido ${JSON.stringify(obtenido)}`,
  );
}

function lanza(descripcion: string, fn: () => unknown, tipo: unknown): void {
  try {
    fn();
    afirmar(descripcion, false, "no lanzó nada");
  } catch (error) {
    // Se comprueba QUÉ excepción y no que haya habido una: un `catch` desnudo
    // convierte un typo en verde.
    afirmar(
      descripcion,
      error instanceof (tipo as new () => Error),
      `lanzó ${error instanceof Error ? error.constructor.name : typeof error}`,
    );
  }
}

console.log("\nFrontera de formato de la ingesta\n");

// ---------------------------------------------------------------------------
console.log("  1. La lista blanca de extensiones");
// ---------------------------------------------------------------------------

igual("un .xlsx", "xlsx", formatoDe("Ahuehuetes AI.xlsx"));
igual("un .xlsb", "xlsb", formatoDe("Ahuehuetes AI.xlsb"));
igual("un .xls", "xls", formatoDe("Budget 2013.xls"));
igual("un .csv", "csv", formatoDe("cobranza.csv"));
igual("mayúsculas, que Windows produce sin avisar", "xlsx", formatoDe("LIBRO.XLSX"));

igual("un .pdf no entra por aquí", null, formatoDe("contrato.pdf"));
igual("un ejecutable, menos", null, formatoDe("factura.exe"));
igual("sin extensión", null, formatoDe("archivo"));

// 🚨 El nombre con dos puntos: se toma la ÚLTIMA extensión, no la primera.
// `reporte.xlsx.exe` es el truco clásico de mostrar un icono de Excel.
igual("doble extensión: manda la última", null, formatoDe("reporte.xlsx.exe"));
igual("y al revés también", "xlsx", formatoDe("reporte.exe.xlsx"));

lanza(
  "leerLibro rechaza el formato antes de mirar los bytes",
  () => leerLibro(new Uint8Array([1, 2, 3]), "cosa.pdf"),
  FormatoNoSoportado,
);

// ---------------------------------------------------------------------------
console.log("\n  2. Un archivo que no es lo que dice ser");
// ---------------------------------------------------------------------------

// 🚨 Esto es lo que separa "no lo pude abrir" de "lo abrí y estaba vacío", y es
// exactamente el modo de falla por el que ExcelJS quedó fuera: con un .xlsb
// devuelve cero hojas SIN lanzar. Si alguien cambia de librería o de versión,
// esta aserción es lo que impide que eso se convierta en una corrida exitosa de
// cero renglones.
lanza(
  "un .xlsx que en realidad es basura no se abre en silencio",
  () =>
    leerLibro(
      new TextEncoder().encode("esto no es un libro de Excel, ni de lejos"),
      "mentiroso.xlsx",
    ),
  LibroIlegible,
);

// ---------------------------------------------------------------------------
console.log("\n  3. Los archivos reales, si están");
// ---------------------------------------------------------------------------

const DESCARGAS = join(homedir(), "Downloads");
const XLSX_REAL = join(DESCARGAS, "Ahuehuetes AI.xlsx");
const XLSB_REAL = join(DESCARGAS, "Ahuehuetes AI.xlsb");
const XLS_REAL = join(DESCARGAS, "Budget Sara del Campo 2013.xls");

function saltar(que: string, ruta: string): void {
  saltadas += 1;
  console.log(`  ⊘ ${que}`);
  console.log(`      falta ${ruta} — no se versiona, lleva PII del cliente`);
}

if (existsSync(XLS_REAL)) {
  const xls = leerLibro(readFileSync(XLS_REAL), XLS_REAL);
  afirmar(
    `un .xls real abre y trae hojas (${xls.hojas.length})`,
    xls.hojas.length > 0,
  );
  afirmar(
    "y sus filas tienen contenido, no solo estructura",
    xls.hojas.some((h) => h.filas.length > 1),
  );
} else {
  saltar("el .xls real", XLS_REAL);
}

if (existsSync(XLSX_REAL) && existsSync(XLSB_REAL)) {
  const a = leerLibro(readFileSync(XLSX_REAL), XLSX_REAL);
  const b = leerLibro(readFileSync(XLSB_REAL), XLSB_REAL);

  igual("el mismo libro en los dos formatos: las mismas hojas",
    a.hojas.map((h) => h.nombre),
    b.hojas.map((h) => h.nombre));

  // --- La aserción de los conteos ---
  const filasPorHoja = (l: typeof a) =>
    Object.fromEntries(l.hojas.map((h) => [h.nombre, h.filas.length]));
  igual(
    "🚨 y el MISMO número de filas, ya recortadas las vacías del final",
    filasPorHoja(a),
    filasPorHoja(b),
  );

  // --- La aserción del dinero ---
  //
  // Recorre todas las celdas numéricas de los dos libros y exige que
  // `decimalDeCelda()` dé la misma cadena. Es la que demuestra que el formato
  // del archivo no mueve un centavo.
  let numericas = 0;
  let doublesDistintos = 0;
  let decimalesDistintos = 0;
  const ejemplos: string[] = [];

  for (let h = 0; h < a.hojas.length; h++) {
    const ha = a.hojas[h]!, hb = b.hojas[h]!;
    const nFilas = Math.min(ha.filas.length, hb.filas.length);
    for (let i = 0; i < nFilas; i++) {
      const fa = ha.filas[i] ?? [], fb = hb.filas[i] ?? [];
      const nCol = Math.max(fa.length, fb.length);
      for (let j = 0; j < nCol; j++) {
        const va = (fa[j] ?? null) as Celda, vb = (fb[j] ?? null) as Celda;
        if (typeof va !== "number" || typeof vb !== "number") continue;
        numericas++;
        if (va !== vb) doublesDistintos++;
        const da = decimalDeCelda(va), db = decimalDeCelda(vb);
        if (da !== db) {
          decimalesDistintos++;
          if (ejemplos.length < 5) {
            ejemplos.push(`${ha.nombre} fila ${i + 1} col ${j + 1}: ${da} vs ${db}`);
          }
        }
      }
    }
  }

  console.log(
    `      ${numericas} celdas numéricas comparadas · ${doublesDistintos} con ` +
      `double distinto entre formatos`,
  );

  // Si esto diera 0, la prueba no probaría nada: querría decir que los dos
  // archivos son idénticos bit a bit y la aserción de abajo se cumpliría por
  // vacío. Es la cota inferior que este proyecto aprendió a poner.
  afirmar(
    "el fixture sirve: los dos formatos SÍ difieren en el double crudo",
    doublesDistintos > 0,
    "los dos archivos dan exactamente los mismos números, así que la aserción " +
      "de abajo no mediría nada",
  );

  afirmar(
    "🚨 y aun así decimalDeCelda() da la MISMA cadena por los dos caminos",
    decimalesDistintos === 0,
    `${decimalesDistintos} celdas difieren tras redondear: ${ejemplos.join(" | ")}`,
  );
} else {
  saltar("la comparación .xlsx contra .xlsb", `${XLSX_REAL} y su .xlsb`);
}

// ---------------------------------------------------------------------------
console.log("\n  4. decimalDeCelda(), sin archivos");
// ---------------------------------------------------------------------------

igual("un entero lleva sus dos decimales", "6900.00", decimalDeCelda(6900));
igual("el double feo del .xlsb se redondea", "2548271.18", decimalDeCelda(2548271.1799999997));
igual("y el bonito del .xlsx da lo mismo", "2548271.18", decimalDeCelda(2548271.18));
igual("una escala distinta, para m2", "4068.3551", decimalDeCelda(4068.35510001, 4));

// **No interpreta cadenas, a propósito.** Un "1,234.00" con coma de miles es un
// problema del perfil de mapeo, no del lector: adivinar aquí sería el "nunca se
// adivina una columna" que este task defiende, aplicado a la celda.
igual("una cadena no es un monto", null, decimalDeCelda("1,234.00"));
igual("ni una fecha", null, decimalDeCelda(new Date()));
igual("ni un booleano", null, decimalDeCelda(true));
igual("ni una celda vacía", null, decimalDeCelda(null));
igual("ni un infinito, que sale de dividir entre cero en Excel", null, decimalDeCelda(Infinity));
igual("ni un NaN", null, decimalDeCelda(NaN));

console.log();
if (fallas) {
  console.log(`  ${fallas} falla(s). La frontera de formato no se sostiene.\n`);
  process.exit(1);
}
if (saltadas) {
  console.log(
    `  Las aserciones que corrieron pasan, pero ${saltadas} bloque(s) se ` +
      `SALTARON por falta de los archivos del cliente.`,
  );
  console.log(
    `  Esto NO es verde completo: las dos aserciones que comparan formatos son ` +
      `justo las de esos bloques.\n`,
  );
  process.exit(0);
}
console.log("  Todas las pruebas de formato pasan. El formato no mueve un centavo.\n");
