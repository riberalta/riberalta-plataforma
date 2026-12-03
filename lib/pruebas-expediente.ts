import {
  admiteImagenes,
  esArchivoServibleEnLinea,
  esImagenGuardada,
  esPdfGuardado,
  agruparPorCategoria,
  nombreSeguro,
  rutaDeStorage,
  validarArchivo,
  type CategoriaMedio,
} from "./expediente.ts";

/**
 * Pruebas de las reglas del expediente — task 017.
 *
 *   npm run pruebas:expediente
 *
 * `lib/expediente.ts` es lógica pura y **la comparten la Server Action que sube
 * y el componente que pinta**. Que las dos llamen a las mismas funciones es lo
 * que impide que se desincronicen — el bug que este proyecto ya cometió dos
 * veces con una pantalla y su CSV.
 *
 * Sin base y sin navegador: se ejecuta en menos de un segundo, así que no hay
 * excusa para no correrla.
 */

let fallas = 0;

function afirmar(descripcion: string, condicion: boolean): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
}

function igual(descripcion: string, esperado: unknown, obtenido: unknown): void {
  const ok = JSON.stringify(esperado) === JSON.stringify(obtenido);
  if (ok) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(
    `  ✗ ${descripcion}\n      esperado ${JSON.stringify(esperado)}\n      obtenido ${JSON.stringify(obtenido)}`,
  );
}

console.log("\nReglas del expediente — task 017\n");

// ---------------------------------------------------------------------------
console.log("  Validación de archivo");
// ---------------------------------------------------------------------------

afirmar(
  "un PDF va a planos",
  validarArchivo("application/pdf", 1000, "plano").ok,
);
afirmar(
  "un JPG va a renders",
  validarArchivo("image/jpeg", 1000, "render").ok,
);

// El cruce tipo × categoría es la comprobación que más fácil se olvida, y sin
// ella la galería intentaría pintar un PDF como imagen.
afirmar(
  "un PDF NO va a renders",
  !validarArchivo("application/pdf", 1000, "render").ok,
);
afirmar(
  "un JPG sí va a planos (recorte por unidad, task 042)",
  validarArchivo("image/jpeg", 1000, "plano").ok,
);
afirmar(
  "un JPG NO va a documentos",
  !validarArchivo("image/jpeg", 1000, "documento").ok,
);

// Las dos que deciden qué se sirve en línea (task 042).
afirmar("planos admite imágenes", admiteImagenes("plano"));
afirmar("documentos NO admite imágenes", !admiteImagenes("documento"));
afirmar("un .jpg guardado es imagen", esImagenGuardada("p/u/d.jpg"));
afirmar("un .pdf guardado NO es imagen", !esImagenGuardada("p/u/d.pdf"));
afirmar("un .pdf guardado es PDF (task 059)", esPdfGuardado("p/u/d.PDF"));
afirmar("un .jpg no es PDF", !esPdfGuardado("p/u/d.jpg"));
afirmar("null no es PDF", !esPdfGuardado(null));
afirmar("🚨 en línea se sirven imagen y PDF, nada más", esArchivoServibleEnLinea("p/u/d.pdf") && esArchivoServibleEnLinea("p/u/d.webp") && !esArchivoServibleEnLinea("p/u/d.xlsx") && !esArchivoServibleEnLinea(null));
afirmar("sin ruta NO es imagen", !esImagenGuardada(null));
afirmar("un .bin NO es imagen", !esImagenGuardada("p/u/d.bin"));

afirmar(
  "un ejecutable no entra por ningún lado",
  !validarArchivo("application/x-msdownload", 1000, "documento").ok,
);
afirmar(
  "un SVG tampoco: es XML y puede traer script",
  !validarArchivo("image/svg+xml", 1000, "render").ok,
);
afirmar(
  "un tipo vacío tampoco",
  !validarArchivo("", 1000, "documento").ok,
);

// Cero bytes pasa cualquier "menor que el máximo" y no es un archivo.
afirmar(
  "un archivo de 0 bytes se rechaza",
  !validarArchivo("application/pdf", 0, "documento").ok,
);
afirmar(
  "51 MB se rechaza",
  !validarArchivo("application/pdf", 53_000_000, "documento").ok,
);
afirmar(
  "exactamente 50 MB se acepta — el límite es inclusivo",
  validarArchivo("application/pdf", 52_428_800, "documento").ok,
);

// ---------------------------------------------------------------------------
console.log("\n  Saneado del nombre");
// ---------------------------------------------------------------------------

// Las barras se vuelven guiones y DESPUÉS los `..` se colapsan a `.`, así que
// el resultado sanea más de lo que uno espera a primera vista. La expectativa
// original de esta prueba decía "..-..-etc-passwd" y estaba mal: el código hace
// más, no menos.
igual(
  "el recorrido de rutas se neutraliza",
  ".-.-etc-passwd",
  nombreSeguro("../../etc/passwd"),
);
afirmar(
  "y no queda ni una barra ni un `..` en el resultado",
  !nombreSeguro("../../etc/passwd").includes("/") &&
    !nombreSeguro("../../etc/passwd").includes(".."),
);
igual(
  "las barras invertidas también",
  "C:-Users-x-contrato.pdf",
  nombreSeguro("C:\\Users\\x\\contrato.pdf"),
);
igual(
  "los acentos y espacios se conservan: es el nombre que el cliente reconoce",
  "Contrato de compraventa — Depto 3B.pdf",
  nombreSeguro("Contrato de compraventa — Depto 3B.pdf"),
);
igual(
  "los caracteres de control se van",
  "contrato.pdf",
  nombreSeguro("contra\u0000to\u001f.pdf\u007f"),
);
igual(
  "un nombre de pura basura no revienta ni se inventa",
  "archivo",
  nombreSeguro("\u0000\u0001  \u007f"),
);
afirmar(
  "un nombre larguísimo se recorta",
  nombreSeguro("a".repeat(400)).length === 120,
);

// ---------------------------------------------------------------------------
console.log("\n  Ruta en Storage");
// ---------------------------------------------------------------------------

const RUTA = rutaDeStorage("proy-1", "uni-2", "doc-3", "application/pdf");
igual("se arma solo con ids del servidor", "proy-1/uni-2/doc-3.pdf", RUTA);

afirmar(
  "🚨 el nombre del cliente NO aparece en la ruta",
  !rutaDeStorage("p", "u", "d", "image/jpeg").includes("passwd") &&
    rutaDeStorage("p", "u", "d", "image/jpeg") === "p/u/d.jpg",
);

igual(
  "un tipo que no conocemos no rompe la ruta",
  "p/u/d.bin",
  rutaDeStorage("p", "u", "d", "application/loquesea"),
);

// ---------------------------------------------------------------------------
console.log("\n  Agrupado");
// ---------------------------------------------------------------------------

const ARCHIVOS: { categoria: CategoriaMedio; nombre: string }[] = [
  { categoria: "documento", nombre: "contrato.pdf" },
  { categoria: "render", nombre: "sala.jpg" },
  { categoria: "render", nombre: "recamara.jpg" },
];

const GRUPOS = agruparPorCategoria(ARCHIVOS);

igual(
  "devuelve las cuatro categorías, incluidas las vacías",
  ["render", "foto", "plano", "documento"],
  GRUPOS.map((g) => g.categoria),
);
igual(
  "en el orden del expediente, no alfabético ni el de llegada",
  [2, 0, 0, 1],
  GRUPOS.map((g) => g.archivos.length),
);
afirmar(
  "las vacías vienen con arreglo vacío, no ausentes: hay que poder subirles algo",
  GRUPOS.filter((g) => g.archivos.length === 0).length === 2,
);

console.log(
  fallas === 0
    ? "\n  Todas las pruebas del expediente pasan.\n"
    : `\n  ${fallas} falla(s).\n`,
);

if (fallas > 0) process.exitCode = 1;
