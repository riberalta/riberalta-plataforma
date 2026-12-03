import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { leerLibro } from "./ingesta/libro.ts";
import {
  detectarPerfil,
  firmaDeHojasRequeridas,
  verificarLayout,
} from "./ingesta/firma-layout.ts";
import type { PerfilActivo, PerfilMapeo } from "./ingesta/perfil.ts";

/**
 * Pruebas de la detección de firma de layout — task 022, Fase A (T2).
 *
 *   npm run pruebas:firma-layout
 *
 * Usa el perfil real de task 021 (`modelo_financiero_ai_v1.json`) y, si están,
 * los archivos sintéticos de San Jerónimo. Ninguno de los dos lleva PII —el
 * perfil es configuración y San Jerónimo es sintético a propósito— así que a
 * diferencia de `pruebas-libro.ts` esta prueba no debería tener que saltarse
 * nada en una máquina que haya corrido el task 021.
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

const RAIZ = join(import.meta.dirname, "..");
const RUTA_PERFIL = join(
  RAIZ,
  "Desarrollo/plataforma/ingesta/mapping_profiles/modelo_financiero_ai_v1.json",
);
const RUTA_FIXTURE = join(
  RAIZ,
  "Desarrollo/plataforma/ingesta/pruebas_fixtures/san_jeronimo_sintetico",
  "San Jeronimo Sintetico - Mes 30.xlsx",
);

console.log("\nDetección de firma de layout\n");

// ---------------------------------------------------------------------------
console.log("  1. firmaDeHojasRequeridas() — estable y sin importar el orden");
// ---------------------------------------------------------------------------

afirmar(
  "el orden de las hojas no cambia la firma",
  firmaDeHojasRequeridas(["A", "B", "C"]) === firmaDeHojasRequeridas(["C", "A", "B"]),
);
afirmar(
  "hojas distintas dan firmas distintas",
  firmaDeHojasRequeridas(["A", "B"]) !== firmaDeHojasRequeridas(["A", "B", "C"]),
);
afirmar(
  "es un sha256 en hex (64 caracteres)",
  /^[0-9a-f]{64}$/.test(firmaDeHojasRequeridas(["A"])),
);

// ---------------------------------------------------------------------------
console.log("\n  2. verificarLayout() con perfiles fabricados");
// ---------------------------------------------------------------------------

const LIBRO_MINIMO = {
  formato: "xlsx" as const,
  hojas: [
    { nombre: "Hoja Uno", filas: [["Col A", "Col B"], [1, 2]] },
  ],
};

const PERFIL_QUE_COINCIDE: PerfilMapeo = {
  nombre: "prueba",
  version: 1,
  firma_layout: { hojas_requeridas: ["Hoja Uno"] },
  hojas: [
    {
      hoja: "Hoja Uno",
      fila_encabezado: 0,
      destino_default: "canonico.algo",
      columnas: {
        "Col A": { campo: "a", tipo: "texto" },
        "Col B": { campo: "b", tipo: "dinero" },
      },
    },
  ],
};

afirmar(
  "coincide cuando hoja y columnas están",
  verificarLayout(LIBRO_MINIMO, PERFIL_QUE_COINCIDE).ok,
);

const SIN_LA_HOJA: PerfilMapeo = {
  ...PERFIL_QUE_COINCIDE,
  firma_layout: { hojas_requeridas: ["Hoja Que No Existe"] },
};
const resultadoSinHoja = verificarLayout(LIBRO_MINIMO, SIN_LA_HOJA);
afirmar("falla si falta una hoja requerida", !resultadoSinHoja.ok);
afirmar(
  "y dice cuál falta",
  !resultadoSinHoja.ok && resultadoSinHoja.motivo.includes("Hoja Que No Existe"),
);

const CON_COLUMNA_DE_MAS: PerfilMapeo = {
  ...PERFIL_QUE_COINCIDE,
  hojas: [
    {
      ...PERFIL_QUE_COINCIDE.hojas[0]!,
      columnas: {
        ...PERFIL_QUE_COINCIDE.hojas[0]!.columnas,
        "Col C Que No Está": { campo: "c", tipo: "texto" },
      },
    },
  ],
};
const resultadoColFaltante = verificarLayout(LIBRO_MINIMO, CON_COLUMNA_DE_MAS);
afirmar("falla si falta una columna requerida", !resultadoColFaltante.ok);
afirmar(
  "y nombra la hoja y la columna",
  !resultadoColFaltante.ok &&
    resultadoColFaltante.motivo.includes("Col C Que No Está"),
);

const CON_COLUMNA_IGNORADA_AUSENTE: PerfilMapeo = {
  ...PERFIL_QUE_COINCIDE,
  hojas: [
    {
      ...PERFIL_QUE_COINCIDE.hojas[0]!,
      columnas: {
        ...PERFIL_QUE_COINCIDE.hojas[0]!.columnas,
        "Col Ignorable": { campo: null, tipo: "ignorar" },
      },
    },
  ],
};
afirmar(
  "una columna 'ignorar' ausente NO tumba la verificación",
  verificarLayout(LIBRO_MINIMO, CON_COLUMNA_IGNORADA_AUSENTE).ok,
);

// El encabezado en la fila 4 (índice 3), como modelo_financiero_ai_v1.
const LIBRO_CON_TITULO = {
  formato: "xlsx" as const,
  hojas: [
    {
      nombre: "Con Título",
      filas: [
        [null, null],
        [null, null],
        [null, "Un título"],
        ["Col A", "Col B"],
        [1, 2],
      ],
    },
  ],
};
const PERFIL_CON_OFFSET: PerfilMapeo = {
  nombre: "prueba-offset",
  version: 1,
  firma_layout: { hojas_requeridas: ["Con Título"] },
  hojas: [
    {
      hoja: "Con Título",
      fila_encabezado: 3,
      destino_default: "canonico.algo",
      columnas: { "Col A": { campo: "a", tipo: "texto" } },
    },
  ],
};
afirmar(
  "respeta fila_encabezado — el encabezado no siempre está en la fila 1",
  verificarLayout(LIBRO_CON_TITULO, PERFIL_CON_OFFSET).ok,
);
afirmar(
  "y falla si se verificara contra la fila 1 por error (control negativo)",
  !verificarLayout(LIBRO_CON_TITULO, { ...PERFIL_CON_OFFSET, hojas: [{ ...PERFIL_CON_OFFSET.hojas[0]!, fila_encabezado: 0 }] }).ok,
);

// ---------------------------------------------------------------------------
console.log("\n  3. detectarPerfil() — cero, uno, y más de un candidato");
// ---------------------------------------------------------------------------

function comoActivo(definicion: PerfilMapeo, id: string): PerfilActivo {
  return {
    id,
    organizacionId: "org-1",
    nombre: definicion.nombre,
    version: definicion.version,
    firmaLayout: firmaDeHojasRequeridas(definicion.firma_layout.hojas_requeridas),
    definicion,
  };
}

const sinCandidatos = detectarPerfil(LIBRO_MINIMO, []);
afirmar("cero perfiles activos: no reconocido", !sinCandidatos.reconocido);

const unCandidato = detectarPerfil(LIBRO_MINIMO, [
  comoActivo(PERFIL_QUE_COINCIDE, "p1"),
]);
afirmar("un candidato que coincide: reconocido", unCandidato.reconocido);

const ningunoCoincide = detectarPerfil(LIBRO_MINIMO, [comoActivo(SIN_LA_HOJA, "p1")]);
afirmar(
  "un candidato que NO coincide: no reconocido, no se adivina",
  !ningunoCoincide.reconocido,
);

const dosCoinciden = detectarPerfil(LIBRO_MINIMO, [
  comoActivo(PERFIL_QUE_COINCIDE, "p1"),
  comoActivo({ ...PERFIL_QUE_COINCIDE, nombre: "prueba-gemela" }, "p2"),
]);
afirmar(
  "🚨 dos candidatos que coinciden: ambigüedad, no se elige uno al azar",
  !dosCoinciden.reconocido,
);
afirmar(
  "y el motivo nombra a los dos",
  !dosCoinciden.reconocido &&
    dosCoinciden.motivo.includes("prueba") &&
    dosCoinciden.motivo.includes("prueba-gemela"),
);

// ---------------------------------------------------------------------------
console.log("\n  4. El perfil real de task 021 contra un archivo real de San Jerónimo");
// ---------------------------------------------------------------------------

if (existsSync(RUTA_PERFIL) && existsSync(RUTA_FIXTURE)) {
  const definicion = JSON.parse(readFileSync(RUTA_PERFIL, "utf-8")) as PerfilMapeo;
  const libro = leerLibro(readFileSync(RUTA_FIXTURE), RUTA_FIXTURE);

  const resultado = verificarLayout(libro, definicion);
  afirmar(
    "🚨 modelo_financiero_ai_v1 reconoce San Jerónimo Mes 30 tal cual lo escribió el ETL de Python",
    resultado.ok,
    !resultado.ok ? resultado.motivo : "",
  );

  const deteccion = detectarPerfil(libro, [comoActivo(definicion, "modelo-financiero-ai-v1")]);
  afirmar("y detectarPerfil() lo elige como único candidato", deteccion.reconocido);

  // Control negativo: un perfil con una hoja que San Jerónimo no tiene no debe
  // colarse por casualidad.
  const perfilQueNoDebeMatchear: PerfilMapeo = {
    ...definicion,
    firma_layout: { hojas_requeridas: ["Hoja Inventada Que No Existe"] },
  };
  afirmar(
    "un perfil con una hoja inventada NO reconoce el mismo archivo",
    !verificarLayout(libro, perfilQueNoDebeMatchear).ok,
  );
} else {
  saltadas += 1;
  console.log("  ⊘ perfil real + fixture de San Jerónimo");
  console.log(
    `      falta ${!existsSync(RUTA_PERFIL) ? RUTA_PERFIL : RUTA_FIXTURE} — ` +
      "corre el task 021 primero, o genera los fixtures con " +
      "generar_san_jeronimo_sintetico.py",
  );
}

console.log();
if (fallas) {
  console.log(`  ${fallas} falla(s). La detección de firma no se sostiene.\n`);
  process.exit(1);
}
if (saltadas) {
  console.log(
    `  Las aserciones que corrieron pasan, pero ${saltadas} bloque(s) se ` +
      "SALTARON por falta de los fixtures de San Jerónimo.\n",
  );
  process.exit(0);
}
console.log("  Todas las pruebas de firma de layout pasan.\n");
