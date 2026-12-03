import assert from "node:assert/strict";

import {
  conceptoCanonico,
  etiquetaCanonica,
  numerar,
  pesos,
  resumenDeConceptos,
  type Renglon,
} from "./pactado-hoja.ts";

/**
 * Pruebas de la lectura de `Cobranza_Contrato` — task 057.
 *   npm run pruebas:pactado-hoja
 */

let fallas = 0;
function igual<T>(nombre: string, esperado: T, obtenido: T): void {
  try {
    assert.deepEqual(obtenido, esperado);
    console.log(`  ✓ ${nombre}`);
  } catch (e) {
    fallas += 1;
    console.error(`  ✗ ${nombre}\n${e instanceof Error ? e.message : e}`);
  }
}

console.log("Lectura de la hoja pactada (task 057)");

// Arrange / Act / Assert — etiquetas
igual("PH-1 → PH-01 (la hoja de Alberto no lleva cero)", "PH-01", etiquetaCanonica("PH-1"));
igual("PJ-3 → PJ-03", "PJ-03", etiquetaCanonica("PJ-3"));
igual("PH-03 se queda PH-03", "PH-03", etiquetaCanonica("PH-03"));
igual("201 numérico (201.0 en la hoja) → '201'", "201", etiquetaCanonica(201));
igual("'201.0' texto → '201'", "201", etiquetaCanonica("201.0"));
igual("algo que no es etiqueta se devuelve tal cual, recortado", "Aportación RA", etiquetaCanonica(" Aportación RA "));

// Conceptos
igual("Anticipo → anticipo", "anticipo", conceptoCanonico("Anticipo"));
igual("Depósito Inicial → anticipo", "anticipo", conceptoCanonico("Depósito Inicial"));
igual("Mensualidad → mensualidad", "mensualidad", conceptoCanonico("Mensualidad"));
igual("Pago → mensualidad (así lo usa la hoja para los pagos calendarizados)", "mensualidad", conceptoCanonico("Pago"));
igual("Escrituración (con acento) → escrituracion", "escrituracion", conceptoCanonico("Escrituración"));
igual("Apartado → apartado", "apartado", conceptoCanonico("Apartado"));
igual("desconocido → otro, no revienta", "otro", conceptoCanonico("Bono"));
igual("null → otro", "otro", conceptoCanonico(null));

// pesos()
igual("pesos positivo", "1,234.56", pesos(BigInt(123456)));
igual("🚨 pesos negativo: el signo una sola vez al frente (−150.50, no −150.−50)", "-150.50", pesos(BigInt(-15050)));
igual("pesos cero", "0.00", pesos(BigInt(0)));

// numerar()
const r = (fila: number, etiqueta: string, fecha: string, monto = "1.00"): Renglon => ({
  fila,
  etiqueta,
  concepto: "mensualidad",
  conceptoCrudo: "Pago",
  monto,
  fecha,
});
const entrada = [r(5, "PH-01", "2027-01-15"), r(2, "PH-01", "2026-09-15"), r(3, "201", "2026-02-15"), r(4, "PH-01", "2026-09-15")];
const copia = structuredClone(entrada);
const plan = numerar(entrada);
igual(
  "numera por unidad en orden de fecha y desempata por fila; business_key plan:<etiqueta>:<n>",
  [
    ["PH-01", 1, "2026-09-15", 2, "plan:PH-01:1"],
    ["PH-01", 2, "2026-09-15", 4, "plan:PH-01:2"],
    ["PH-01", 3, "2027-01-15", 5, "plan:PH-01:3"],
    ["201", 1, "2026-02-15", 3, "plan:201:1"],
  ],
  plan.map((p) => [p.etiqueta, p.numeroPago, p.fecha, p.fila, p.businessKey]),
);
igual("numerar no muta la entrada", copia, entrada);

// resumenDeConceptos()
const conOtro = [...entrada, { ...r(9, "PH-01", "2026-03-01"), concepto: "otro" as const, conceptoCrudo: "Bono" }];
igual(
  "resumen por concepto y lo que cayó en otro, con el texto crudo",
  { porConcepto: { apartado: 0, anticipo: 0, mensualidad: 4, finiquito: 0, escrituracion: 0, otro: 1 }, enOtro: ["Bono"] },
  resumenDeConceptos(conOtro),
);

if (fallas > 0) {
  console.error(`\n${fallas} prueba(s) fallaron.`);
  process.exit(1);
}
console.log("  Todas las pruebas de la hoja pactada pasan.");
