import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { sumarDecimales as sumar } from "./ingesta/dinero.ts";
import { leerLibro } from "./ingesta/libro.ts";
import { mapearGastos, mapearIngresos } from "./ingesta/mapeo-modelo-financiero-ai.ts";
import type { Libro } from "./ingesta/libro.ts";
import type { PerfilMapeo } from "./ingesta/perfil.ts";

/**
 * Regresión del extractor de TypeScript contra el ETL de Python — task 022
 * Fase A / Fase F adelantada.
 *
 *   npm run pruebas:mapeo-modelo-financiero-ai
 *
 * ---------------------------------------------------------------------------
 * EL CRITERIO DURO DEL TASK 022, VERIFICADO AQUÍ
 * ---------------------------------------------------------------------------
 * "El servicio tiene que reproducir exactamente lo que ya probó el ETL de
 * Python del task 021 — egresos totales y las nueve partidas de San Jerónimo
 * Mes 30, delta 0.00 contra Avance de Egresos." Esta prueba compara contra
 * los números que `etl_modelo_financiero_ai.py` ya dejó verificados: 188
 * gastos por $810,389,633.41, 1,630 pagos por $1,059,432,959.95, 0 renglones
 * incompletos.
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
const RUTA_FIXTURES = join(
  RAIZ,
  "Desarrollo/plataforma/ingesta/pruebas_fixtures/san_jeronimo_sintetico",
);

console.log("\nMapeo de modelo_financiero_ai_v1 contra San Jerónimo\n");

if (!existsSync(RUTA_PERFIL) || !existsSync(RUTA_FIXTURES)) {
  console.log("  ⊘ Todo el bloque — falta el perfil o los fixtures de San Jerónimo.");
  console.log(`      corre el task 021 primero (${RUTA_PERFIL})`);
  process.exit(0);
}

const definicion = JSON.parse(readFileSync(RUTA_PERFIL, "utf-8")) as PerfilMapeo;

// ---------------------------------------------------------------------------
console.log("  Mes 30 — el estado final, acumulado, de los 30 meses");
// ---------------------------------------------------------------------------

const rutaMes30 = join(RUTA_FIXTURES, "San Jeronimo Sintetico - Mes 30.xlsx");
if (!existsSync(rutaMes30)) {
  saltadas += 1;
  console.log(`  ⊘ falta ${rutaMes30}`);
} else {
  const libro = leerLibro(readFileSync(rutaMes30), rutaMes30);

  const gastos = mapearGastos(libro, definicion);
  const incompletosGastos = gastos.filter((g) => !g.completo);
  const gastosCompletos = gastos.filter((g) => g.completo);

  afirmar("188 renglones de gastos (ni de más ni de menos)", gastos.length === 188,
    `obtenido ${gastos.length}`);
  afirmar("0 gastos incompletos", incompletosGastos.length === 0,
    incompletosGastos.map((g) => `fila ${g.fila}: ${g.motivoDuda}`).join(" | "));

  const sumaGastos = sumar(gastosCompletos.map((g) => g.propuesta!.monto));
  afirmar(
    "🚨 suma de Total Pago = $810,389,633.41, idéntico al ETL de Python",
    sumaGastos === "810389633.41",
    `obtenido ${sumaGastos}`,
  );

  // Los business_key tienen que ser únicos — si dos renglones colisionaran,
  // uno pisaría al otro al insertar (o al promover, por el índice único de
  // negocio) y la suma de arriba estaría mintiendo por partida doble.
  const clavesGastos = gastosCompletos.map((g) => g.businessKey);
  afirmar(
    "las business_key de gastos son todas únicas",
    new Set(clavesGastos).size === clavesGastos.length,
  );

  const ingresos = mapearIngresos(libro, definicion);
  const incompletosIngresos = ingresos.filter((p) => !p.completo);
  const ingresosCompletos = ingresos.filter((p) => p.completo);

  afirmar("1,630 renglones de ingresos", ingresos.length === 1630,
    `obtenido ${ingresos.length}`);
  afirmar("0 ingresos incompletos", incompletosIngresos.length === 0,
    incompletosIngresos.slice(0, 3).map((p) => `fila ${p.fila}: ${p.motivoDuda}`).join(" | "));

  const sumaIngresos = sumar(ingresosCompletos.map((p) => p.propuesta!.monto));
  afirmar(
    "🚨 suma de Importe = $1,059,432,959.95, idéntico al ETL de Python",
    sumaIngresos === "1059432959.95",
    `obtenido ${sumaIngresos}`,
  );

  const clavesIngresos = ingresosCompletos.map((p) => p.businessKey);
  afirmar(
    "las business_key de ingresos son todas únicas",
    new Set(clavesIngresos).size === clavesIngresos.length,
  );

  // Task 031: cuenta_default del perfil, no una columna del archivo —
  // verificado que TODOS los renglones completos la traen.
  const sinCuenta = ingresosCompletos.filter((p) => p.propuesta!.cuenta?.nombre !== "Fideicomiso 10395");
  afirmar(
    "🚨 todos los ingresos proponen cuenta = Fideicomiso 10395 (cuenta_default del perfil, task 031)",
    sinCuenta.length === 0,
    `${sinCuenta.length} renglones sin esa cuenta`,
  );

  // Egresos por partida — las nueve, cada una al centavo (cifras_control_modelo_financiero_ai.json).
  const ESPERADO_POR_PARTIDA: Record<string, string> = {
    Terreno: "178323000.00",
    Obra: "429630625.25",
    TramitesyLicencias: "33070455.00",
    Ventas: "37879758.00",
    MarketingyComerzialización: "10822787.92",
    EstudiosyProyectos: "21645576.00",
    Imprevistos: "51137673.25",
    "Gestion Inmobiliaria": "37879758.00",
    "Gastos Legales y Notariales": "9999999.99",
  };
  const porPartida = new Map<string, string[]>();
  for (const g of gastosCompletos) {
    const nombre = g.propuesta!.partida.nombre;
    porPartida.set(nombre, [...(porPartida.get(nombre) ?? []), g.propuesta!.monto]);
  }
  for (const [partida, esperado] of Object.entries(ESPERADO_POR_PARTIDA)) {
    const obtenido = sumar(porPartida.get(partida) ?? []);
    afirmar(`partida "${partida}": ${esperado}`, obtenido === esperado, `obtenido ${obtenido}`);
  }
  const partidasDeMas = [...porPartida.keys()].filter((p) => !(p in ESPERADO_POR_PARTIDA));
  afirmar("sin partidas de más", partidasDeMas.length === 0, partidasDeMas.join(", "));
}

// ---------------------------------------------------------------------------
console.log("\n  La mecánica mes a mes — meses 1, 6 y 15, no solo el final");
// ---------------------------------------------------------------------------

const ESPERADO_POR_MES: Record<string, { gastos: number; totalGastos: string; ingresos: number; totalIngresos: string }> = {
  "Mes 01": { gastos: 7, totalGastos: "166854757.24", ingresos: 5, totalIngresos: "8556160.00" },
  "Mes 06": { gastos: 43, totalGastos: "272515909.38", ingresos: 105, totalIngresos: "75554554.43" },
  "Mes 15": { gastos: 97, totalGastos: "469369921.50", ingresos: 509, totalIngresos: "224460412.18" },
};

for (const [mes, esperado] of Object.entries(ESPERADO_POR_MES)) {
  const ruta = join(RUTA_FIXTURES, `San Jeronimo Sintetico - ${mes}.xlsx`);
  if (!existsSync(ruta)) {
    saltadas += 1;
    console.log(`  ⊘ ${mes} — falta ${ruta}`);
    continue;
  }
  const libro = leerLibro(readFileSync(ruta), ruta);
  const gastos = mapearGastos(libro, definicion).filter((g) => g.completo);
  const ingresos = mapearIngresos(libro, definicion).filter((p) => p.completo);

  afirmar(`${mes}: ${esperado.gastos} gastos`, gastos.length === esperado.gastos,
    `obtenido ${gastos.length}`);
  afirmar(
    `${mes}: gastos suman ${esperado.totalGastos}`,
    sumar(gastos.map((g) => g.propuesta!.monto)) === esperado.totalGastos,
    `obtenido ${sumar(gastos.map((g) => g.propuesta!.monto))}`,
  );
  afirmar(`${mes}: ${esperado.ingresos} ingresos`, ingresos.length === esperado.ingresos,
    `obtenido ${ingresos.length}`);
  afirmar(
    `${mes}: ingresos suman ${esperado.totalIngresos}`,
    sumar(ingresos.map((p) => p.propuesta!.monto)) === esperado.totalIngresos,
    `obtenido ${sumar(ingresos.map((p) => p.propuesta!.monto))}`,
  );
}

// ---------------------------------------------------------------------------
console.log("\n  Task 039 §2.B/§3.1 — proveedor obligatorio en costo_duro/costo_blando");
// ---------------------------------------------------------------------------

/**
 * Libro sintético mínimo, no un fixture — cuatro filas de relleno más el
 * encabezado real en la fila 4 (índice 3, `fila_encabezado` del perfil),
 * mismo layout que el archivo real, y dos renglones de gasto.
 */
function libroSinteticoDeGastos(filas: readonly (readonly (string | number)[])[]): Libro {
  const relleno = ["", "", "", "", "", "", "", "", ""];
  const encabezado = [
    "Solicitud de Recursos",
    "Estimación ",
    "Partida Presupuestal",
    "Sub Partida",
    "Proveedor o Destinatario",
    "Total Pago",
    "Fecha Solicitud",
    "Froma de Pago",
    "Datos Bancarios",
  ];
  return {
    formato: "xlsx",
    hojas: [
      {
        nombre: "Conglomerado de Gastos ",
        filas: [relleno, relleno, relleno, encabezado, ...filas],
      },
    ],
  };
}

{
  const libro = libroSinteticoDeGastos([
    // Obra (costo_duro) sin proveedor — debe volverse duda.
    [1, 1, "Obra", "Prueba sin proveedor", "", 1000, "2026-01-01", "", ""],
    // Gastos Legales y Notariales (costo_blando en este perfil) sin
    // proveedor — también debe volverse duda: la regla es por naturaleza,
    // no por una lista de partidas a mano.
    [2, 1, "Gastos Legales y Notariales", "Prueba sin proveedor", "", 500, "2026-01-01", "", ""],
    // Ventas (comercialización) sin proveedor — NO debe ser duda.
    [3, 1, "Ventas", "Prueba sin proveedor", "", 300, "2026-01-01", "", ""],
    // Obra CON proveedor — sigue completo, el cambio no exige nada extra.
    [4, 1, "Obra", "Prueba con proveedor", "Constructora X", 700, "2026-01-01", "", ""],
  ]);

  const gastos = mapearGastos(libro, definicion);
  afirmar("4 renglones sintéticos", gastos.length === 4, `obtenido ${gastos.length}`);

  const obraSinProveedor = gastos[0]!;
  afirmar(
    "🚨 Obra sin proveedor → duda, no se promueve en silencio",
    !obraSinProveedor.completo && obraSinProveedor.motivoDuda?.includes("proveedor") === true,
    `completo=${obraSinProveedor.completo} motivoDuda=${obraSinProveedor.motivoDuda}`,
  );

  const notarialSinProveedor = gastos[1]!;
  afirmar(
    "Gastos Legales y Notariales (costo_blando) sin proveedor → también duda",
    !notarialSinProveedor.completo,
    `completo=${notarialSinProveedor.completo} motivoDuda=${notarialSinProveedor.motivoDuda}`,
  );

  const ventasSinProveedor = gastos[2]!;
  afirmar(
    "Ventas (comercialización) sin proveedor → sigue completo, no lo exige",
    ventasSinProveedor.completo,
    `completo=${ventasSinProveedor.completo} motivoDuda=${ventasSinProveedor.motivoDuda}`,
  );

  const obraConProveedor = gastos[3]!;
  afirmar(
    "Obra CON proveedor → completo, como siempre",
    obraConProveedor.completo,
    `completo=${obraConProveedor.completo} motivoDuda=${obraConProveedor.motivoDuda}`,
  );
}

console.log();
if (fallas) {
  console.log(`  ${fallas} falla(s). El extractor de TypeScript NO reproduce al ETL de Python.\n`);
  process.exit(1);
}
if (saltadas) {
  console.log(`  Las aserciones que corrieron pasan, pero ${saltadas} archivo(s) faltaron.\n`);
  process.exit(0);
}
console.log("  El extractor de TypeScript reproduce exactamente al ETL de Python.\n");
