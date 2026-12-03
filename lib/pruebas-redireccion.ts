import { proyectoDeRuta } from "./proyecto-en-ruta.ts";
import { rutaInternaSegura } from "./redireccion.ts";

/**
 * Pruebas del guardia de redirección — code review del task 008.
 *
 *   npm run pruebas:redireccion
 *
 * Lo que está en juego es una **redirección abierta después del login**: la
 * víctima recibe un enlace al dominio real, escribe su contraseña real en la
 * pantalla real, y acaba en el sitio del atacante con la apariencia de haber
 * pasado por un acceso legítimo. Por eso la mitad de este archivo son intentos
 * de saltarse la regla, y esa mitad es la que importa.
 *
 * Sin base y sin navegador.
 */

let fallas = 0;

function igual(descripcion: string, esperado: string, obtenido: string): void {
  if (esperado === obtenido) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(
    `  ✗ ${descripcion}\n      esperado ${JSON.stringify(esperado)}\n      obtenido ${JSON.stringify(obtenido)}`,
  );
}

/** Lo que de verdad hace el navegador con lo que devolvemos. */
function aDondeLleva(ruta: string): string {
  return new URL(ruta, "https://riberalta.app/login").origin;
}

console.log("\nGuardia de redirección después del acceso\n");

// ---------------------------------------------------------------------------
console.log("  Rutas internas, que tienen que pasar");
// ---------------------------------------------------------------------------

igual("la raíz", "/", rutaInternaSegura("/"));
igual(
  "una ruta normal",
  "/proyectos/abc/trazabilidad",
  rutaInternaSegura("/proyectos/abc/trazabilidad"),
);
igual(
  "🚨 CON query string: es de lo que depende que una liga compartida no pierda " +
    "sus filtros al pasar por el login",
  "/proyectos/abc/trazabilidad?partida=x&origen=y",
  rutaInternaSegura("/proyectos/abc/trazabilidad?partida=x&origen=y"),
);
igual(
  "con guiones, que son la mitad de las rutas del producto",
  "/aviso-de-privacidad",
  rutaInternaSegura("/aviso-de-privacidad"),
);
igual("con fragmento", "/x#y", rutaInternaSegura("/x#y"));

// ---------------------------------------------------------------------------
console.log("\n  Lo que sale del dominio, que es el ataque");
// ---------------------------------------------------------------------------

// Primero se demuestra que el peligro es real y no teórico: así, si algún día
// alguien "simplifica" el guardia, este archivo explica por qué existía.
igual(
  "demostración: dos barras NO son una ruta, son una URL sin protocolo",
  "https://evil.mx",
  aDondeLleva("//evil.mx/phish"),
);

igual(
  "🚨 dos barras — lo que `startsWith('/')` dejaba pasar",
  "/",
  rutaInternaSegura("//evil.mx/phish"),
);
igual("tres barras", "/", rutaInternaSegura("///evil.mx"));
igual("contrabarra, que algunos navegadores normalizan a barra", "/", rutaInternaSegura("/\\evil.mx"));
igual("barra y contrabarra", "/", rutaInternaSegura("/\\/evil.mx"));
igual("una URL completa", "/", rutaInternaSegura("https://evil.mx"));
igual("sin protocolo pero con host", "/", rutaInternaSegura("evil.mx"));
igual("javascript:", "/", rutaInternaSegura("javascript:alert(1)"));
igual("data:", "/", rutaInternaSegura("data:text/html,<script>"));
igual("una ruta relativa sin barra", "/", rutaInternaSegura("proyectos/abc"));

// ---------------------------------------------------------------------------
console.log("\n  Espacios y control: lo validado y lo navegado tienen que ser lo mismo");
// ---------------------------------------------------------------------------

igual(
  "🚨 tabulador antes de las dos barras: algunos parsers lo recortan ANTES de " +
    "mirar la forma, y entonces se navega algo distinto de lo que se validó",
  "/",
  rutaInternaSegura("/\t/evil.mx"),
);
igual("salto de línea", "/", rutaInternaSegura("/\n//evil.mx"));
igual("retorno de carro", "/", rutaInternaSegura("/\r/evil.mx"));
igual("un espacio en medio", "/", rutaInternaSegura("/pro yectos"));
igual("un nulo", "/", rutaInternaSegura("/x\u0000y"));

// ---------------------------------------------------------------------------
console.log("\n  Ausencias");
// ---------------------------------------------------------------------------

igual("null", "/", rutaInternaSegura(null));
igual("undefined", "/", rutaInternaSegura(undefined));
igual("la cadena vacía", "/", rutaInternaSegura(""));

// ---------------------------------------------------------------------------
console.log("\n  Y lo que de verdad importa: a dónde lleva lo que devolvemos");
// ---------------------------------------------------------------------------

const ATAQUES = [
  "//evil.mx/phish",
  "///evil.mx",
  "/\\evil.mx",
  "https://evil.mx",
  "/\t/evil.mx",
  "/\n//evil.mx",
  "evil.mx",
];

for (const ataque of ATAQUES) {
  igual(
    `ninguna salida se va del dominio: ${JSON.stringify(ataque)}`,
    "https://riberalta.app",
    aDondeLleva(rutaInternaSegura(ataque)),
  );
}

// -- Task 050: el menú, el selector y el pie siguen al proyecto de la URL -----------------------------
const AGUILAS = "4a1d0212-c844-4ca4-8836-86eff458f7ad";
igual("proyecto de una ruta de unidad", AGUILAS, proyectoDeRuta(`/proyectos/${AGUILAS}/inventario/7d137a49-f1f8-4de6-8082-ab4d45a8e0b6`) ?? "");
igual("sin proyecto en /organizacion", "", proyectoDeRuta("/organizacion/equipo") ?? "");

console.log(
  fallas === 0
    ? "\n  Todas las pruebas de redirección pasan.\n"
    : `\n  ${fallas} falla(s).\n`,
);

if (fallas > 0) process.exitCode = 1;
