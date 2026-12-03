/**
 * Pruebas del candado de cifras del asistente (task 048) — puras, sin base.
 *
 *   npm run pruebas:verificar-cifras
 */
import { cifrasDelTexto, cifrasSinRespaldo, respaldoDeResultados, respaldoDeTextos } from "./asistente/verificar-cifras.ts";

const fallas: string[] = [];
function check(descripcion: string, obtenido: unknown, esperado: unknown) {
  const a = JSON.stringify(obtenido);
  const b = JSON.stringify(esperado);
  if (a !== b) fallas.push(`${descripcion}\n    esperado: ${b}\n    obtenido: ${a}`);
}

const herramientas = [
  JSON.stringify({ valor_total: "183795000.000000", vendido: 116545000, cobrado: "22479291.96" }),
  JSON.stringify([{ partida: "Obra", presupuestado: 83480000, erogado: 202400, pct_ejercido: 0.24 }]),
  JSON.stringify([{ mes: "2026-10-01", recibido: -300500, sin_unidad: -629000 }]),
  "Error al ejecutar la herramienta: timeout",
];
const respaldo = respaldoDeResultados(herramientas);

check(
  "extrae montos con miles, decimales, $ y signo",
  cifrasDelTexto("vendido $116,545,000.00, cobrado 22,479,291.96, 0.24% ejercido, -$300,500.00"),
  ["116545000.00", "22479291.96", "0.24", "-300500.00"],
);
check("ignora conteos y años sin separador", cifrasDelTexto("8 de 12 unidades en 2026"), []);
check(
  "respuesta fiel: nada sin respaldo",
  cifrasSinRespaldo("Valor $183,795,000.00; vendido 116,545,000.00; obra 83,480,000.00 contra 202,400.00 (0.24%).", respaldo),
  [],
);
check(
  "el caso real de DeepSeek: cifras inventadas antes de consultar",
  cifrasSinRespaldo("El valor total es de $172,800,000.00 y lo cobrado asciende a $109,902,550.00.", respaldo),
  ["172800000.00", "109902550.00"],
);
check("una devolución citada en positivo sí tiene respaldo", cifrasSinRespaldo("devolución de 629,000.00", respaldo), []);
check("un negativo presentado como ganancia NO tiene respaldo", cifrasSinRespaldo("utilidad de 629,000.00", respaldo), ["629000.00"]);
check("millones sin decimales se revisan", cifrasSinRespaldo("vale unos $183 M", respaldo), ["183000000.00"]);
check("millones exactos con respaldo pasan", cifrasSinRespaldo("vendido 116.545 millones", respaldo), []);
check(
  "repetir la cifra que escribió el usuario no es inventar",
  cifrasSinRespaldo("Con $5,000,000.00 adicionales…", new Set([...respaldo, ...respaldoDeTextos(["¿y si cobramos $5,000,000.00?"])])),
  [],
);
check("redondear a millones no está respaldado", cifrasSinRespaldo("unos 116.5 millones", respaldo), ["116500000.00"]);
check("sin herramientas, cualquier monto queda sin respaldo", cifrasSinRespaldo("$1,000.00", new Set()), ["1000.00"]);

if (fallas.length) {
  console.log(`\n  ${fallas.length} falla(s):\n`);
  for (const f of fallas) console.log(`  - ${f}\n`);
  process.exit(1);
}
console.log("\n  Todas las pruebas del candado de cifras pasan.\n");
