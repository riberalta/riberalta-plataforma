import { restarDecimales, sumarDecimales } from "./ingesta/dinero.ts";
import { numerosComoTexto } from "./ingesta/json-decimales.ts";

/**
 * Pruebas de la aritmética decimal exacta — task 022 (`sumarDecimales`) y
 * task 034 (`restarDecimales`).
 *
 *   npm run pruebas:dinero
 *
 * Sin conexión. Hasta el 7-sep-2026 `sumarDecimales` solo se ejercía dentro
 * de `pruebas:mapeo-modelo-financiero-ai`, que necesita los 30 archivos de
 * San Jerónimo (fuera de git) y por eso no corre en CI; esta suite sí.
 */

let fallas = 0;

function igual(descripcion: string, esperado: string | null, real: string | null): void {
  if (esperado === real) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
  console.log(`      esperado ${JSON.stringify(esperado)}, real ${JSON.stringify(real)}`);
}

console.log("\nAritmética decimal exacta\n");

console.log("  1. sumarDecimales()");
igual("0.1 + 0.2 = 0.30 (no 0.30000000000000004)", "0.30", sumarDecimales(["0.1", "0.2"]));
igual("suma de nueve dígitos con centavos, exacta", "213821134.93", sumarDecimales(["213821134.92", "0.01"]));
igual("negativos", "-0.50", sumarDecimales(["1.00", "-1.50"]));
igual("vacío es cero", "0.00", sumarDecimales([]));
igual("enteros sin punto", "3.00", sumarDecimales(["1", "2"]));

console.log("  2. restarDecimales()");
igual("resta de dinero, escala 2", "8556160.00", restarDecimales("175410917.24", "166854757.24"));
igual("resultado negativo", "-0.01", restarDecimales("1.00", "1.01"));
igual("porcentaje de v_pyl, escala 4", "0.0001", restarDecimales("25.1235", "25.1234", 4));
igual("cero exacto", "0.00", restarDecimales("100.00", "100.00"));
igual("null si falta el primero", null, restarDecimales(null, "1.00"));

console.log("  3. numerosComoTexto() — el JSON de simular_corrida sin pasar por number");
const jsonPyl = '{"antes": {"cobrado": 1059432959.95, "margen_pct": 25.1219, "por_vender": null, "vendido": 1082278800.000000, "proyecto_id": "67f3ec8b-d9f8-5d8d-8543-64bf904e4e36", "nota": "tiene 12.5 adentro"}, "conteos": {"gastos": 191, "delta": -1837658.60}}';
const parseado = JSON.parse(numerosComoTexto(jsonPyl)) as {
  antes: { cobrado: unknown; margen_pct: unknown; por_vender: unknown; vendido: unknown; proyecto_id: unknown; nota: unknown };
  conteos: { gastos: unknown; delta: unknown };
};
igual("numeric(18,2) llega como texto exacto", "1059432959.95", parseado.antes.cobrado as string);
igual("numeric(7,4) conserva sus cuatro decimales", "25.1219", parseado.antes.margen_pct as string);
igual("seis decimales de v_valor_proyecto, intactos", "1082278800.000000", parseado.antes.vendido as string);
igual("negativo con signo", "-1837658.60", parseado.conteos.delta as string);
igual("entero", "191", parseado.conteos.gastos as string);
igual("null sigue siendo null", null, parseado.antes.por_vender as null);
igual("un número dentro de una cadena no se toca", "tiene 12.5 adentro", parseado.antes.nota as string);
igual("un uuid con dígitos no se rompe", "67f3ec8b-d9f8-5d8d-8543-64bf904e4e36", parseado.antes.proyecto_id as string);
igual("restarDecimales acepta lo que sale de aquí", "-0.1698", restarDecimales("24.9521", parseado.antes.margen_pct as string, 4));
igual("null si falta el segundo", null, restarDecimales("1.00", undefined));
igual("escala 0", "-2", restarDecimales("3", "5", 0));

console.log(fallas === 0 ? "\n  Todo en verde.\n" : `\n  ${fallas} falla(s).\n`);
process.exit(fallas === 0 ? 0 : 1);
