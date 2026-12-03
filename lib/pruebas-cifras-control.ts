import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  extraerCifrasControl,
  HojaDeCifrasControlInvalida,
} from "./ingesta/cifras-control-modelo-financiero-ai.ts";

/**
 * Pruebas de T4 (validar) para `modelo_financiero_ai_v1` — task 022 Fase A.
 *
 *   npm run pruebas:cifras-control
 *
 * Compara contra las mismas cifras que `etl_modelo_financiero_ai.py::extraer_cifras_control()`
 * ya dejó verificadas en el task 021 — es el mismo mecanismo (seguir la
 * fórmula hasta `Egresos Por Fecha` cuando el caché se perdió), portado.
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
const RUTA_FIXTURES = join(
  RAIZ,
  "Desarrollo/plataforma/ingesta/pruebas_fixtures/san_jeronimo_sintetico",
);

console.log("\nCifras de control de modelo_financiero_ai_v1 (T4)\n");

if (!existsSync(RUTA_FIXTURES)) {
  console.log(`  ⊘ Todo el bloque — faltan los fixtures de San Jerónimo (${RUTA_FIXTURES})`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
console.log("  1. Un archivo sin la hoja, o sin una fila TOTAL");
// ---------------------------------------------------------------------------

// SheetJS es permisivo con texto plano: lo interpreta como CSV de una hoja en
// vez de lanzar. Por eso la aserción que importa no es "no abre" —abre— sino
// que sin la hoja "Avance de Egresos" (ni una fila TOTAL), esta función no
// devuelve ceros en silencio: lanza `HojaDeCifrasControlInvalida`.
try {
  extraerCifrasControl(new TextEncoder().encode("esto no tiene ninguna hoja de Excel real"));
  afirmar("🚨 lanza en vez de devolver ceros cuando no hay hoja que validar", false);
} catch (error) {
  afirmar(
    "sin 'Avance de Egresos' (ni fila TOTAL), lanza HojaDeCifrasControlInvalida",
    error instanceof HojaDeCifrasControlInvalida,
    `lanzó ${error instanceof Error ? error.constructor.name : typeof error}`,
  );
}

// ---------------------------------------------------------------------------
console.log("\n  2. Los 4 cortes de San Jerónimo, contra las cifras ya verificadas en el task 021");
// ---------------------------------------------------------------------------

const ESPERADO: Record<string, { total: string; partidas: Record<string, string> }> = {
  "Mes 01": { total: "166854757.24", partidas: {} },
  "Mes 06": { total: "272515909.38", partidas: {} },
  "Mes 15": { total: "469369921.50", partidas: {} },
  "Mes 30": {
    total: "810389633.41",
    partidas: {
      Terreno: "178323000.00",
      Obra: "429630625.25",
      TramitesyLicencias: "33070455.00",
      Ventas: "37879758.00",
      MarketingyComerzialización: "10822787.92",
      EstudiosyProyectos: "21645576.00",
      Imprevistos: "51137673.25",
      "Gestion Inmobiliaria": "37879758.00",
      "Gastos Legales y Notariales": "9999999.99",
    },
  },
};

for (const [mes, esperado] of Object.entries(ESPERADO)) {
  const ruta = join(RUTA_FIXTURES, `San Jeronimo Sintetico - ${mes}.xlsx`);
  if (!existsSync(ruta)) {
    saltadas += 1;
    console.log(`  ⊘ ${mes} — falta ${ruta}`);
    continue;
  }

  const cifras = extraerCifrasControl(readFileSync(ruta));

  afirmar(
    `${mes}: egresos totales = ${esperado.total}`,
    cifras.egresosTotales === esperado.total,
    `obtenido ${cifras.egresosTotales}`,
  );

  for (const [partida, montoEsperado] of Object.entries(esperado.partidas)) {
    afirmar(
      `${mes}: partida "${partida}" = ${montoEsperado}`,
      cifras.egresosPorPartida[partida] === montoEsperado,
      `obtenido ${cifras.egresosPorPartida[partida]}`,
    );
  }

  if (Object.keys(esperado.partidas).length > 0) {
    const partidasDeMas = Object.keys(cifras.egresosPorPartida).filter(
      (p) => !(p in esperado.partidas),
    );
    afirmar(`${mes}: sin partidas de más`, partidasDeMas.length === 0, partidasDeMas.join(", "));
  }
}

console.log();
if (fallas) {
  console.log(`  ${fallas} falla(s). T4 no reproduce las cifras del ETL de Python.\n`);
  process.exit(1);
}
if (saltadas) {
  console.log(`  Las aserciones que corrieron pasan, pero ${saltadas} archivo(s) faltaron.\n`);
  process.exit(0);
}
console.log("  T4 reproduce exactamente las cifras de control del ETL de Python.\n");
