import {
  acotar,
  dominioDe,
  escalaLineal,
  indicesVisibles,
  marcas,
  proporcionPct,
  segmentosDeDona,
} from "./graficas/escala.ts";
import { serieN } from "./graficas/series.ts";

/**
 * Pruebas de las escalas de presentación — task 027.
 *
 *   npm run pruebas:graficas
 *
 * Sin conexión: es la única aritmética que las gráficas hacen (mínimo,
 * máximo, proporción a píxeles), y por eso es la que tiene que estar
 * probada — si `dominioDe` se equivoca, todas las gráficas mienten a la vez.
 */

let fallas = 0;

function afirmar(descripcion: string, condicion: boolean, detalle = ""): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
  if (detalle) console.log(`      ${detalle}`);
}

function igual(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
}

console.log("\nEscalas de presentación — lógica pura\n");

console.log("  1. dominioDe()");
afirmar("sin valores → null", dominioDe([]) === null);
afirmar("solo nulls → null", dominioDe([null, undefined, NaN]) === null);
afirmar(
  "🚨 incluye el cero por default: [3, 8] → [0, 8]",
  igual(dominioDe([3, 8]) ?? [], [0, 8]),
);
afirmar(
  "negativos y positivos: [-5, 2] → [-5, 2]",
  igual(dominioDe([-5, 2, null]) ?? [], [-5, 2]),
);
afirmar(
  "solo negativos con cero: [-5, -2] → [-5, 0]",
  igual(dominioDe([-5, -2]) ?? [], [-5, 0]),
);
afirmar(
  "sin cero cuando se pide: [3, 8] → [3, 8]",
  igual(dominioDe([3, 8], { incluirCero: false }) ?? [], [3, 8]),
);
afirmar("un solo valor: [7] → [0, 7]", igual(dominioDe([7]) ?? [], [0, 7]));

console.log("\n  2. escalaLineal()");
const e = escalaLineal([0, 100], [0, 200]);
afirmar("0 → 0", e(0) === 0);
afirmar("50 → 100", e(50) === 100);
afirmar("100 → 200", e(100) === 200);
afirmar("fuera del dominio no se acota (eso es acotar())", e(150) === 300);
const invertida = escalaLineal([0, 10], [100, 0]);
afirmar("rango invertido (eje Y de SVG): 10 → 0, 0 → 100", invertida(10) === 0 && invertida(0) === 100);
const degenerada = escalaLineal([5, 5], [0, 100]);
afirmar("🚨 dominio degenerado no da NaN: [5,5] → el valor cae al arranque", degenerada(5) === 0);
afirmar("dominio degenerado en cero tampoco", escalaLineal([0, 0], [0, 100])(0) === 0);

console.log("\n  3. acotar() y proporcionPct()");
afirmar("acotar(140, 0, 100) = 100", acotar(140, 0, 100) === 100);
afirmar("acotar(-3, 0, 100) = 0", acotar(-3, 0, 100) === 0);
afirmar("25 de 100 → 25 %", proporcionPct(25, 100) === 25);
afirmar("🚨 más del total se acota a 100 (partida sobregirada)", proporcionPct(140, 100) === 100);
afirmar("🚨 valor negativo (notas de crédito) → 0 de ancho, no ancho negativo", proporcionPct(-5, 100) === 0);
afirmar("sin total → null, no 0", proporcionPct(25, null) === null);
afirmar("total cero → null (no se divide entre cero)", proporcionPct(25, 0) === null);
afirmar("valor null → null", proporcionPct(null, 100) === null);

console.log("\n  4. marcas()");
afirmar("[0, 100] → 0, 20, 40, 60, 80, 100", igual(marcas([0, 100], 5), [0, 20, 40, 60, 80, 100]));
afirmar(
  "dinero grande: [0, 810_389_633] con 4 → múltiplos redondos que cubren el máximo",
  (() => { const m = marcas([0, 810_389_633], 4); return m[0] === 0 && m[m.length - 1] >= 810_389_633 && m.every((v) => v % 200_000_000 === 0); })(),
  JSON.stringify(marcas([0, 810_389_633], 4)),
);
afirmar("🚨 dominio con negativos incluye el cero: [-30, 70]", marcas([-30, 70], 4).includes(0));
afirmar("dominio degenerado no revienta", marcas([5, 5], 4).length > 0);
afirmar("sin -0 en las marcas", !Object.is(marcas([-30, 70], 4).find((v) => v === 0), -0));

console.log("\n  5. indicesVisibles()");
afirmar("caben todas: 5 de 8 → {0,1,2,3,4}", igual([...indicesVisibles(5, 8)].sort((a, b) => a - b), [0, 1, 2, 3, 4]));
const v = indicesVisibles(30, 6);
afirmar("30 meses con 6 etiquetas: incluye la primera y la última", v.has(0) && v.has(29));
afirmar("y no más de 6", v.size <= 6, `size = ${v.size}`);
afirmar("cero etiquetas → vacío", indicesVisibles(0, 6).size === 0);

console.log("\n  6. serieN()");
afirmar("0 → 1, 6 → 7, 7 → 1 (da la vuelta)", serieN(0) === 1 && serieN(6) === 7 && serieN(7) === 1);

console.log("\n  7. segmentosDeDona() — task 033");
const dona = segmentosDeDona(
  [
    { etiqueta: "Obra", valor: 500 },
    { etiqueta: "Terreno", valor: 300 },
    { etiqueta: "Ventas", valor: 200 },
  ],
  1000,
);
afirmar(
  "🚨 la suma de los arcos da 360°, no más ni menos",
  Math.abs(dona.reduce((suma, s) => suma + (s.anguloFin - s.anguloInicio), 0) - 360) < 1e-9,
);
afirmar(
  "ordena de mayor a menor: Obra primero",
  dona[0].etiqueta === "Obra" && dona[0].fraccion === 0.5,
);
afirmar(
  "el arco de Obra arranca en 0° y mide 180°",
  dona[0].anguloInicio === 0 && dona[0].anguloFin === 180,
);
afirmar(
  "el de Ventas (el más chico) cierra exacto en 360°",
  Math.abs(dona[2].anguloFin - 360) < 1e-9,
);
const conCero = segmentosDeDona(
  [{ etiqueta: "Con dato", valor: 100 }, { etiqueta: "Sin dato", valor: 0 }],
  100,
);
afirmar(
  "🚨 un segmento en cero no dibuja arco (inicio = fin) pero sigue en la lista",
  conCero.some((s) => s.etiqueta === "Sin dato" && s.anguloFin === s.anguloInicio),
);
afirmar(
  "🚨 total <= 0 no revienta: todas las fracciones caen a 0, ningún arco",
  segmentosDeDona([{ etiqueta: "A", valor: 5 }], 0).every((s) => s.fraccion === 0 && s.anguloFin === s.anguloInicio),
);
afirmar(
  "un valor negativo no produce arco negativo",
  segmentosDeDona([{ etiqueta: "Nota de crédito", valor: -50 }, { etiqueta: "B", valor: 50 }], 50)
    .find((s) => s.etiqueta === "Nota de crédito")!.fraccion === 0,
);

console.log("\n  8. Área — el eje cero cae DENTRO del rango, no en el borde (task 033)");
// Capital acumulado: siempre negativo hasta el final, como San Jerónimo hoy
// ($0 a −$250M y de vuelta a positivo el último mes). El área rellena hasta
// la línea de cero, así que esa línea tiene que caer dentro del alto del
// SVG, no pegada a un extremo — si cayera en el borde, un acumulado que
// nunca cruza cero (como el caso real de hoy) se pintaría como un rectángulo
// sin forma de área.
const dominioCapital = dominioDe([-250_000_000, -180_000_000, -50_000_000, 12_000_000]);
afirmar("el dominio incluye el cero aunque ningún dato sea exactamente 0", igual(dominioCapital ?? [], [-250_000_000, 12_000_000]));
const yDeCapital = escalaLineal(dominioCapital!, [200, 0]);
const yCero = yDeCapital(0);
afirmar("🚨 la línea de cero cae dentro del alto del SVG, no en 0 ni en 200", yCero > 0 && yCero < 200);
afirmar("el mínimo (el pico de exposición) cae en la base del área", yDeCapital(dominioCapital![0]) === 200);

console.log();
if (fallas) {
  console.log(`  ${fallas} falla(s). Las escalas no se sostienen.\n`);
  process.exit(1);
}
console.log("  Todas las escalas se sostienen.\n");
