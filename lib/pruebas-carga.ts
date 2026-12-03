import {
  esLayoutNoReconocido,
  esModuloCarga,
  estadoDeTarjeta,
  MODULOS_CARGA,
  puedeDescartarse,
  ultimaCorridaPorModulo,
  validarArchivoDeCarga,
  type CorridaMinima,
  type ModuloCarga,
} from "./carga.ts";

/**
 * Pruebas de la lógica pura de la zona de carga — task 022 B.3/B.4.
 *
 *   npm run pruebas:carga
 *
 * Sin conexión: son las funciones que deciden qué tarjeta pinta cada estado
 * y cuál corrida es la más reciente de un módulo — el mismo tipo de lógica
 * que ya prueban `pruebas-egresos.ts`/`pruebas-inventario.ts` para sus
 * dominios.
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

console.log("\nLa zona de carga — lógica pura\n");

// ---------------------------------------------------------------------------
console.log("  1. validarArchivoDeCarga()");
// ---------------------------------------------------------------------------

afirmar("un .xlsx de tamaño normal pasa", validarArchivoDeCarga("modelo.xlsx", 100_000).ok);
afirmar("un .xlsb también", validarArchivoDeCarga("modelo.xlsb", 100_000).ok);
afirmar(
  "un .pdf no pasa — no está en la lista blanca",
  !validarArchivoDeCarga("estado_cuenta.pdf", 100_000).ok,
);
afirmar("un archivo vacío no pasa", !validarArchivoDeCarga("modelo.xlsx", 0).ok);
afirmar(
  "un archivo de más de 25 MB no pasa",
  !validarArchivoDeCarga("modelo.xlsx", 26_214_401).ok,
);
afirmar(
  "exactamente 25 MB sí pasa — el límite es inclusivo",
  validarArchivoDeCarga("modelo.xlsx", 26_214_400).ok,
);

// ---------------------------------------------------------------------------
console.log("\n  2. esModuloCarga()");
// ---------------------------------------------------------------------------

for (const modulo of MODULOS_CARGA) {
  afirmar(`"${modulo}" es un módulo válido`, esModuloCarga(modulo));
}
afirmar("un módulo inventado no lo es", !esModuloCarga("facturacion"));
afirmar("una cadena vacía no lo es", !esModuloCarga(""));

// ---------------------------------------------------------------------------
console.log("\n  3. estadoDeTarjeta()");
// ---------------------------------------------------------------------------

function corrida(
  estado: CorridaMinima["estado"],
  renglonesLeidos = 0,
  errorTexto: string | null = null,
): CorridaMinima {
  return { estado, renglonesLeidos, errorTexto };
}

afirmar("sin corrida → sin_cargar", estadoDeTarjeta(undefined) === "sin_cargar");
afirmar("sin corrida (null) → sin_cargar", estadoDeTarjeta(null) === "sin_cargar");
afirmar("pendiente → en_proceso", estadoDeTarjeta(corrida("pendiente")) === "en_proceso");
afirmar("extrayendo → en_proceso", estadoDeTarjeta(corrida("extrayendo")) === "en_proceso");
afirmar("en_revision → en_revision", estadoDeTarjeta(corrida("en_revision")) === "en_revision");
afirmar("promovida → promovida", estadoDeTarjeta(corrida("promovida")) === "promovida");
afirmar("error → error", estadoDeTarjeta(corrida("error")) === "error");
afirmar(
  "🚨 rechazada es su propio estado (task 026) — ya no colapsa a error, que ofrecería Reintentar",
  estadoDeTarjeta(corrida("rechazada")) === "rechazada",
);

// ---------------------------------------------------------------------------
console.log("\n  4. esLayoutNoReconocido()");
// ---------------------------------------------------------------------------

afirmar(
  "🚨 en_revision con 0 renglones y un motivo → SÍ es layout no reconocido",
  esLayoutNoReconocido(corrida("en_revision", 0, "Ningún perfil activo coincide.")),
);
afirmar(
  "en_revision con renglones leídos (T4, no T2) → NO lo es",
  !esLayoutNoReconocido(corrida("en_revision", 188, "La suma no coincide con Avance de Egresos.")),
);
afirmar(
  "en_revision con 0 renglones pero SIN motivo → NO lo es (no debería pasar, pero no se adivina)",
  !esLayoutNoReconocido(corrida("en_revision", 0, null)),
);
afirmar("promovida con 0 renglones → NO lo es (otro estado)", !esLayoutNoReconocido(corrida("promovida", 0)));
afirmar("sin corrida → NO lo es", !esLayoutNoReconocido(null));

// ---------------------------------------------------------------------------
console.log("\n  4b. puedeDescartarse() — task 026");
// ---------------------------------------------------------------------------

afirmar("en_revision sin renglones (layout no reconocido) → sí", puedeDescartarse(corrida("en_revision", 0, "x")));
afirmar("en_revision con renglones (archivo equivocado) → sí", puedeDescartarse(corrida("en_revision", 188)));
afirmar("error → sí", puedeDescartarse(corrida("error")));
afirmar("🚨 promovida → NO (ya escribió en canónico)", !puedeDescartarse(corrida("promovida")));
afirmar("🚨 pendiente → NO (el extractor puede estar escribiendo)", !puedeDescartarse(corrida("pendiente")));
afirmar("extrayendo → NO", !puedeDescartarse(corrida("extrayendo")));
afirmar("rechazada → NO (ya lo está)", !puedeDescartarse(corrida("rechazada")));
afirmar("sin corrida → NO", !puedeDescartarse(null));

// ---------------------------------------------------------------------------
console.log("\n  5. ultimaCorridaPorModulo()");
// ---------------------------------------------------------------------------

type Fila = { id: string; modulo: ModuloCarga | null; estado: CorridaMinima["estado"] };

const filas: Fila[] = [
  { id: "gastos-nueva", modulo: "gastos", estado: "en_revision" },
  { id: "gastos-vieja", modulo: "gastos", estado: "promovida" },
  { id: "obra-unica", modulo: "obra", estado: "error" },
  { id: "sin-modulo", modulo: null, estado: "en_revision" },
];

const mapa = ultimaCorridaPorModulo(filas);

afirmar(
  "🚨 con la lista ya ordenada (más nueva primero), se queda con la primera de cada módulo",
  mapa.get("gastos")?.id === "gastos-nueva",
);
afirmar("y no con la segunda", mapa.get("gastos")?.id !== "gastos-vieja");
afirmar("un módulo con una sola corrida la trae", mapa.get("obra")?.id === "obra-unica");
afirmar("un módulo sin ninguna corrida no aparece en el mapa", !mapa.has("presupuesto"));
afirmar(
  "las filas sin módulo no contaminan el mapa",
  ![...mapa.values()].some((f) => f.id === "sin-modulo"),
);
afirmar("el mapa trae exactamente 2 módulos", mapa.size === 2, `size = ${mapa.size}`);

// El caso real de producción del 3-sep-2026 (task 026): el CSV de prueba
// descartado es más reciente que el Mes 01 promovido.
const conRechazada: Fila[] = [
  { id: "csv-descartado", modulo: "gastos", estado: "rechazada" },
  { id: "mes-01-promovido", modulo: "gastos", estado: "promovida" },
  { id: "obra-descartada", modulo: "obra", estado: "rechazada" },
];
const mapa2 = ultimaCorridaPorModulo(conRechazada);
afirmar(
  "🚨 una rechazada más reciente NO representa al módulo — gana la promovida de abajo",
  mapa2.get("gastos")?.id === "mes-01-promovido",
);
afirmar(
  "un módulo cuya única corrida está rechazada no aparece (tarjeta en sin_cargar)",
  !mapa2.has("obra"),
);

console.log();
if (fallas) {
  console.log(`  ${fallas} falla(s). La lógica de la zona de carga no se sostiene.\n`);
  process.exit(1);
}
console.log("  Toda la lógica pura de la zona de carga se sostiene.\n");
