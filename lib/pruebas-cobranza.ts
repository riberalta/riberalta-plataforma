import {
  claseDeDiferencia,
  COLUMNAS_MESES,
  COLUMNAS_UNIDADES,
  conVentaRegistrada,
  csvDeCobranza,
  esPagoEnCaja,
  hayEspecie,
  enlaceDeVista,
  escribirFiltros,
  esMesIso,
  esSobrepago,
  filtrarMeses,
  filtrarUnidades,
  hayFiltros,
  hayPlanDePagos,
  leerFiltros,
  reconciliar,
  subtotalesPorAnio,
  totalDeMeses,
  totalDeUnidades,
  vistaDeCobranza,
} from "./cobranza.ts";
import type {
  MesDeCobranzaDelProyecto,
  UnidadDeCobranza,
} from "./queries/lectura.ts";

/**
 * Pruebas de las reglas de cobranza — task 006.
 *
 *   npm run pruebas:cobranza
 *
 * ---------------------------------------------------------------------------
 * Qué se está protegiendo
 * ---------------------------------------------------------------------------
 * Tres cosas que, si fallan, la pantalla no revienta: **miente**.
 *
 * 1. **La reconciliación del millón.** Si `sinAplicar` se cayera, la pantalla
 *    mostraría $228.4M de recibido y $227.4M de aplicado sin explicar la
 *    diferencia — el descuadre que esta página existe para señalar volvería a
 *    ser algo que el cliente descubre solo.
 * 2. **Que las unidades disponibles queden fuera.** Su `por_cobrar` es el precio
 *    de lista completo, y en una tabla de cobranza eso se lee como deuda:
 *    convertiría inventario sin vender en cartera vencida.
 * 3. **Que un sobrepago no se pinte como deuda.** Cinco unidades tienen
 *    `por_cobrar` negativo; el signo decide si el renglón dice "nos deben" o
 *    "pagaron de más".
 *
 * Sin base y sin navegador.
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
  if (JSON.stringify(esperado) === JSON.stringify(obtenido)) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(
    `  ✗ ${descripcion}\n      esperado ${JSON.stringify(esperado)}\n      obtenido ${JSON.stringify(obtenido)}`,
  );
}

function mes(
  campos: Partial<MesDeCobranzaDelProyecto> & { mes: string },
): MesDeCobranzaDelProyecto {
  return {
    pagos: 1,
    pagos_sin_unidad: 0,
    programado: 0,
    recibido: 0,
    recibido_sin_unidad: 0,
    diferencia: 0,
    ...campos,
  };
}

function unidad(
  campos: Partial<UnidadDeCobranza> & { etiqueta: string },
): UnidadDeCobranza {
  return {
    unidad_venta_id: `id-${campos.etiqueta}`,
    estatus: "vendida",
    cliente: "Comprador",
    // ⚠️ Los tres DISTINTOS entre sí a propósito. Con `cobrado` y `por_cobrar`
    // en el mismo valor, intercambiar las dos columnas del CSV era invisible
    // para la prueba — y en el archivo con el que se concilia eso dice que se
    // cobró justo lo que falta por cobrar. Lo destapó el análisis de mutación.
    precio_lista: 1_000_000,
    cobrado: 600_000,
    por_cobrar: 400_000,
    unidades_fisicas: 1,
    avance_pct: 60,
    // Task 057. También distintos entre sí, por la misma razón: si `debia_a_hoy`
    // y `diferencia` valieran lo mismo, cruzarlos en el CSV sería invisible.
    pactado_total: 1_000_000,
    debia_a_hoy: 500_000,
    diferencia: 100_000,
    tiene_contrato: true,
    cobrado_especie: 0,
    ...campos,
  };
}

console.log("\nReglas de cobranza — task 006\n");

// ---------------------------------------------------------------------------
console.log("  🚨 La reconciliación del millón");
// ---------------------------------------------------------------------------

// ⚠️ Cifras de EJEMPLO, no las de Ahuehuetes. El comentario anterior decía
// "las cifras reales" y era falso — quien leyera esta prueba creería que cubre
// el dato de producción. Las reales viven en `CONTROL` de
// `lib/pruebas-transporte.ts` y se verifican en su §8, contra la base.
//
// Aquí se eligen legibles a propósito, **pero con centavos**: con enteros
// redondos, la nota del CSV imprimía `213821134.92999986` en producción y esta
// prueba no lo veía. Lo levantó el code review.
const MESES_REALES = [
  mes({ mes: "2024-02-01", pagos: 12, recibido: 5_000_000.11, recibido_sin_unidad: 1_000_000.01, pagos_sin_unidad: 1 }),
  mes({ mes: "2024-01-01", pagos: 8, recibido: 3_000_000.22 }),
];

const R = reconciliar(MESES_REALES);

igual("el recibido es la suma de los meses", 8_000_000.33, R.recibido);
igual("lo sin aplicar sale de su propia columna", 1_000_000.01, R.sinAplicar);
// ⚠️ Esta identidad es TAUTOLÓGICA —`aplicado` se deriva restando— así que no
// demuestra nada por sí sola. Se conserva como red de seguridad contra un
// refactor que la rompa, y **el ancla de verdad es la línea de abajo**: un valor
// absoluto. Lo que demuestra que `aplicado` es correcto de verdad es contrastarlo
// contra la suma del `cobrado` de las unidades, que viene por otro camino, y eso
// lo hace `pruebas:transporte` §8.
igual(
  "recibido = aplicado + sin aplicar (identidad, no prueba)",
  R.recibido,
  R.aplicado + R.sinAplicar,
);
igual(
  "🚨 y el aplicado tiene valor propio: es la cifra que el pie pinta y que el " +
    "cliente compara contra el dashboard",
  7_000_000.32,
  R.aplicado,
);
igual("cuántos pagos son", 1, R.pagosSinUnidad);
igual(
  "y el total de pagos del proyecto, que la banda pinta — se cuenta aquí y no " +
    "en la página, para que no haya aritmética en un componente",
  20,
  R.pagos,
);
afirmar("y la pantalla sabe que tiene algo que señalar", R.hayDescuadre);

const SIN_DESCUADRE = reconciliar([mes({ mes: "2024-01-01", recibido: 500 })]);
afirmar(
  "sin pagos sin unidad no hay nada que reconciliar, y el pie no se pinta",
  !SIN_DESCUADRE.hayDescuadre,
);
igual(
  "y entonces aplicado es todo lo recibido",
  SIN_DESCUADRE.recibido,
  SIN_DESCUADRE.aplicado,
);
igual("sin meses, todo en cero y sin descuadre", true, reconciliar([]).recibido === 0 && !reconciliar([]).hayDescuadre);

// ---------------------------------------------------------------------------
console.log("\n  🚨 Las unidades disponibles no entran");
// ---------------------------------------------------------------------------

const UNIDADES = [
  unidad({ etiqueta: "P1-01", estatus: "vendida" }),
  unidad({ etiqueta: "P1-02", estatus: "escriturada" }),
  unidad({ etiqueta: "P1-03", estatus: "disponible", cobrado: 0, por_cobrar: 1_000_000, cliente: null, avance_pct: 0 }),
  unidad({ etiqueta: "P1-04", estatus: "apartada" }),
  unidad({ etiqueta: "P1-05", estatus: "finiquitada" }),
  unidad({ etiqueta: "P1-06", estatus: "cancelada" }),
];

igual(
  "🚨 la disponible se queda fuera: su 'por cobrar' es el precio completo y en " +
    "una tabla de cobranza se leería como deuda",
  ["P1-01", "P1-02", "P1-04", "P1-05"],
  conVentaRegistrada(UNIDADES).map((u) => u.etiqueta),
);
afirmar(
  "🚨 y la CANCELADA también: es un renglón sin venta —lo dice lib/etiquetas.ts, " +
    "que la pinta junto a disponible— y dejarla inventaría cartera sobre una " +
    "venta que ya no existe. El filtro decía solo `!== disponible` y el enum " +
    "tiene seis valores; lo levantó el code review",
  !conVentaRegistrada(UNIDADES).some((u) => u.estatus === "cancelada"),
);

afirmar(
  "apartada, vendida, escriturada y finiquitada SÍ entran: todas tienen venta",
  conVentaRegistrada(UNIDADES).length === 4,
);

// ---------------------------------------------------------------------------
console.log("\n  🚨 Aportada (permuta) y pago en especie: ni cobranza ni caja");
// ---------------------------------------------------------------------------

const CON_APORTADA = [
  unidad({ etiqueta: "R-01", estatus: "vendida" }),
  unidad({ etiqueta: "R-02", estatus: "aportada", cobrado: 0, por_cobrar: 0, cliente: null, avance_pct: 0, pactado_total: null, debia_a_hoy: null, diferencia: null }),
  // Permuta con pago complementario (D5): tiene plan y por_cobrar > 0, y `v_valor_proyecto` la suma.
  unidad({ etiqueta: "R-03", estatus: "aportada", cobrado: 0, por_cobrar: 56_000_000, cliente: null, avance_pct: 0, pactado_total: 56_000_000, debia_a_hoy: 0, diferencia: 0 }),
];
igual(
  "🚨 una aportada SIN plan (permuta pura) no entra a la tabla de cobranza; una aportada CON plan " +
    "(pago complementario, por_cobrar > 0) sí entra, porque el total del proyecto la suma (migración 050, D5)",
  ["R-01", "R-03"],
  conVentaRegistrada(CON_APORTADA).map((u) => u.etiqueta),
);

afirmar("🚨 un pago en especie NO es caja", !esPagoEnCaja("especie"));
afirmar("🚨 una permuta NO es caja", !esPagoEnCaja("permuta"));
afirmar(
  "transferencia, efectivo, cheque, tarjeta y otro SÍ son caja",
  ["transferencia", "efectivo", "cheque", "tarjeta", "otro"].every((f) => esPagoEnCaja(f)),
);
afirmar(
  "sin forma de pago (null) cuenta como caja, igual que el coalesce de las vistas",
  esPagoEnCaja(null) && esPagoEnCaja(undefined),
);

// ---------------------------------------------------------------------------
console.log("\n  🚨 Un sobrepago no es una deuda");
// ---------------------------------------------------------------------------

afirmar("un por_cobrar negativo es sobrepago", esSobrepago(-7_249_469));
afirmar(
  "y uno negativo por centavos también — es el caso que de verdad distingue " +
    "la guarda de null, porque `null < 0` en JS es false y la aserción de null " +
    "por sí sola pasaba con o sin guarda",
  esSobrepago(-0.01),
);
afirmar("uno positivo no", !esSobrepago(500_000));
afirmar("cero tampoco: está justo pagada", !esSobrepago(0));
afirmar(
  "y null tampoco — sin precio de lista no hay nada que decir, y un null " +
    "tratado como negativo pintaría 'pagaron de más' sobre una unidad sin datos",
  !esSobrepago(null),
);

// ---------------------------------------------------------------------------
console.log("\n  El plan de pagos, detectado con el dato");
// ---------------------------------------------------------------------------

afirmar(
  "hoy no hay plan: los 205 renglones traen programado en 0",
  !hayPlanDePagos(MESES_REALES),
);
afirmar(
  "el día que se cargue, basta un mes con programado para que la tabla cambie sola",
  hayPlanDePagos([...MESES_REALES, mes({ mes: "2024-03-01", programado: 100 })]),
);
afirmar("sin meses, no hay plan", !hayPlanDePagos([]));

// ---------------------------------------------------------------------------
console.log("\n  Filtros");
// ---------------------------------------------------------------------------

igual("un mes válido pasa", "2024-02-01", leerFiltros({ mes: "2024-02-01" }).mes);
igual(
  "un mes que no es el día 1 se descarta: date_trunc guarda el primero",
  null,
  leerFiltros({ mes: "2024-02-15" }).mes,
);
igual("texto se descarta", null, leerFiltros({ mes: "febrero" }).mes);
igual("la búsqueda se recorta", "peña", leerFiltros({ q: "  peña  " }).busqueda);
igual("sin parámetros, los iniciales", { mes: null, busqueda: "" }, leerFiltros({}));
afirmar("esMesIso acepta el día 1", esMesIso("2024-02-01"));
afirmar("y rechaza cualquier otro día", !esMesIso("2024-02-02"));

const CONFILTROS = leerFiltros({ mes: "2024-02-01", q: "peña" });
igual(
  "lo que se escribe se vuelve a leer igual",
  CONFILTROS,
  leerFiltros(Object.fromEntries(new URLSearchParams(escribirFiltros(CONFILTROS)))),
);
igual("sin filtros la liga es la ruta pelada", "", enlaceDeVista(leerFiltros({})));
afirmar("hayFiltros ve el mes solo", hayFiltros(leerFiltros({ mes: "2024-02-01" })));
afirmar("y la búsqueda sola", hayFiltros(leerFiltros({ q: "peña" })));
afirmar("y no ve los que no hay", !hayFiltros(leerFiltros({})));

igual(
  "el filtro de mes acota la tabla mensual",
  ["2024-02-01"],
  filtrarMeses(MESES_REALES, leerFiltros({ mes: "2024-02-01" })).map((m) => m.mes),
);
igual(
  "🚨 la BÚSQUEDA no acota la tabla mensual: un mes no tiene cliente ni unidad, " +
    "y vaciarla se leería como 'en ningún mes entró dinero de este cliente'",
  2,
  filtrarMeses(MESES_REALES, leerFiltros({ q: "peña" })).length,
);

const CON_ACENTO = [
  unidad({ etiqueta: "P1-01", cliente: "María Peña" }),
  unidad({ etiqueta: "P1-02", cliente: "Juan Ruiz" }),
];
igual(
  "la búsqueda ignora acentos: se teclea 'pena' y el cliente es 'Peña'",
  ["P1-01"],
  filtrarUnidades(CON_ACENTO, leerFiltros({ q: "pena" })).map((u) => u.etiqueta),
);
igual(
  "y también busca por etiqueta de unidad",
  ["P1-02"],
  filtrarUnidades(CON_ACENTO, leerFiltros({ q: "p1-02" })).map((u) => u.etiqueta),
);
igual(
  "una unidad sin cliente no revienta la búsqueda",
  [],
  filtrarUnidades([unidad({ etiqueta: "P1-03", cliente: null })], leerFiltros({ q: "x" })),
);

// ---------------------------------------------------------------------------
console.log("\n  El CSV con el que se concilia");
// ---------------------------------------------------------------------------

const CSV = csvDeCobranza(
  "Ahuehuetes",
  "2026-08-11 15:04",
  leerFiltros({ q: "peña" }),
  MESES_REALES,
  conVentaRegistrada(UNIDADES),
  R,
);

afirmar("arranca con el BOM: lo va a abrir Excel", CSV.startsWith("﻿"));
afirmar("dice de qué proyecto es", CSV.includes("# Cobranza — Ahuehuetes"));
afirmar("y de cuándo es el corte", CSV.includes("# Corte: 2026-08-11 15:04"));
afirmar(
  "y de qué vistas sale, para que la cifra tenga a quién citar",
  CSV.includes("lectura.v_cobranza_mensual"),
);
afirmar(
  "🚨 y CON QUÉ FILTROS se generó: sin eso, dos archivos distintos parecen el mismo",
  CSV.includes("busqueda=peña"),
);
afirmar("avisa que lleva nombres de compradores", CSV.includes("compradores"));
afirmar(
  "🚨 lleva la nota de reconciliación DENTRO: sin ella, la columna cobrado no " +
    "cuadra con el recibido y quien concilia cree que le faltan renglones",
  CSV.includes("# Reconciliación:") && CSV.includes("sin aplicar 1000000"),
);
afirmar("trae las dos tablas", CSV.includes("## Recibido por mes") && CSV.includes("## Avance por unidad"));
afirmar(
  "sin plan de pagos, la tabla mensual se colapsa a tres columnas",
  CSV.includes("mes,pagos,recibido"),
);

const CSV_CON_PLAN = csvDeCobranza(
  "Ahuehuetes",
  "2026-08-11 15:04",
  leerFiltros({}),
  [...MESES_REALES, mes({ mes: "2024-03-01", programado: 100, recibido: 90, diferencia: -10 })],
  [],
  R,
);
afirmar(
  "y con plan gana Programado y Diferencia, sin tocar código",
  CSV_CON_PLAN.includes("mes,pagos,programado,recibido,diferencia"),
);

const CSV_SIN_DESCUADRE = csvDeCobranza(
  "Ahuehuetes",
  "2026-08-11 15:04",
  leerFiltros({}),
  [mes({ mes: "2024-01-01", recibido: 500 })],
  [],
  SIN_DESCUADRE,
);
afirmar(
  "sin descuadre no se inventa una nota de reconciliación",
  !CSV_SIN_DESCUADRE.includes("# Reconciliación:"),
);
afirmar(
  "y sin filtros lo dice, en vez de dejar la línea en blanco",
  CSV_SIN_DESCUADRE.includes("# Filtros: ninguno"),
);

// ---------------------------------------------------------------------------
console.log("\n  🚨 El cableado: qué se reconcilia y qué se filtra");
// ---------------------------------------------------------------------------

// Esta sección existe por un hallazgo del code review: la decisión vivía suelta
// en `page.tsx` y en la ruta del CSV, y **cambiar `reconciliar(meses)` por
// `reconciliar(mesesVisibles)` era una línea que no tumbaba ninguna prueba**. El
// efecto: alguien filtra enero-2024 y el pie afirma "Recibido total $3,000,000 =
// aplicado $3,000,000 + sin aplicar $0" — el millón desaparece de la pantalla
// que existe para señalarlo, con la autoridad de una cifra al pie de una tabla.

const SIN_FILTRO = vistaDeCobranza(MESES_REALES, UNIDADES, leerFiltros({}));
const SOLO_ENERO = vistaDeCobranza(
  MESES_REALES,
  UNIDADES,
  // Enero es el mes SIN el pago sin unidad: es el que destapa la mutación.
  leerFiltros({ mes: "2024-01-01" }),
);

igual("sin filtro se ven los dos meses", 2, SIN_FILTRO.mesesVisibles.length);
igual("filtrando enero se ve uno", 1, SOLO_ENERO.mesesVisibles.length);
igual(
  "🚨 y la reconciliación NO cambia: el millón sin aplicar sigue ahí aunque el " +
    "mes que lo contiene no se esté viendo — es una afirmación sobre el " +
    "PROYECTO, no sobre el mes",
  SIN_FILTRO.reconciliacion,
  SOLO_ENERO.reconciliacion,
);
afirmar(
  "y sigue sabiendo que hay descuadre que señalar",
  SOLO_ENERO.reconciliacion.hayDescuadre,
);
// ⚠️ Este caso necesita un mes CON plan y otro sin él, y filtrar al que no lo
// tiene. Con todos los meses en `programado: 0` —que es el dato de hoy— la
// mutación era invisible: filtrar no cambiaba la respuesta.
const MIXTO = [
  mes({ mes: "2024-03-01", programado: 100, recibido: 90 }),
  mes({ mes: "2024-01-01", recibido: 3_000_000.22 }),
];
afirmar(
  "🚨 `conPlan` sale del proyecto entero: filtrando un mes SIN plan sigue " +
    "diciendo que sí hay — si saliera de lo filtrado, la tabla colapsaría a " +
    "tres columnas mientras el banner que lo explica ya no aparece",
  vistaDeCobranza(MIXTO, UNIDADES, leerFiltros({ mes: "2024-01-01" })).conPlan,
);
igual(
  "y con filtro o sin él, la misma respuesta",
  vistaDeCobranza(MIXTO, UNIDADES, leerFiltros({})).conPlan,
  vistaDeCobranza(MIXTO, UNIDADES, leerFiltros({ mes: "2024-01-01" })).conPlan,
);
afirmar("y sabe que hay filtros puestos", SOLO_ENERO.filtrado && !SIN_FILTRO.filtrado);
igual(
  "las unidades pasan por conVentaRegistrada aunque no haya filtro",
  4,
  SIN_FILTRO.unidadesVisibles.length,
);

// ---------------------------------------------------------------------------
console.log("\n  🚨 El cuerpo del CSV, no solo su encabezado");
// ---------------------------------------------------------------------------

// El code review encontró que las doce aserciones del CSV miraban SOLO el
// preámbulo. Con eso, borrar una celda de un renglón corría todas las columnas
// de la derecha —la contadora conciliaría `precio_lista` contra `cobrado`— con
// la batería entera en verde.

// ⚠️ Se quita el BOM antes de partir: la PRIMERA línea empieza con `\ufeff` y
// no con `#`, así que un filtro ingenuo de comentarios la deja pasar y la cuenta
// como renglón de dato. Lo descubrió esta misma prueba al escribirla.
const RENGLONES = CSV.replace("\ufeff", "").split("\r\n");
const DATOS = RENGLONES.filter((l) => l && !l.startsWith("#"));

igual(
  "🚨 el renglón de una unidad trae sus once columnas, en orden (task 057: " +
    "tiene_contrato, debia_a_hoy y diferencia después de por_cobrar)",
  "P1-01,Comprador,vendida,1,1000000,600000,400000,si,500000,100000,60,0",
  RENGLONES.find((l) => l.startsWith("P1-01,")),
);
igual(
  "y el encabezado de la tabla por unidad las nombra en ese mismo orden",
  "unidad,cliente,estatus,unidades_fisicas,precio_lista,cobrado,por_cobrar,tiene_contrato,debia_a_hoy,diferencia,avance_pct,cobrado_especie",
  COLUMNAS_UNIDADES.join(","),
);
igual(
  "🚨 y el de un mes, las tres suyas — sin plan de pagos",
  "2024-02-01,12,5000000.11",
  RENGLONES.find((l) => l.startsWith("2024-02-01,")),
);
afirmar(
  "todos los renglones de dato tienen el número de campos de su tabla: uno de " +
    "menos corre las columnas de la derecha en silencio",
  DATOS.every(
    (l) =>
      l.split(",").length === COLUMNAS_UNIDADES.length ||
      l.split(",").length === COLUMNAS_MESES.length ||
      l === COLUMNAS_UNIDADES.join(",") ||
      l === COLUMNAS_MESES.join(","),
  ),
);
igual(
  "y están todos: dos meses y cuatro unidades, más sus dos encabezados",
  8,
  DATOS.length,
);
afirmar(
  "🚨 la cancelada tampoco entra al archivo — no basta con esconderla en la " +
    "pantalla, el CSV es el documento con el que se concilia",
  !CSV.includes("cancelada"),
);
afirmar(
  "la nota de reconciliación imprime dos decimales",
  CSV.includes("sin aplicar 1000000.01"),
);

// 🚨 Y el caso que de verdad lo prueba: una suma que DRIFTA. `100000.1 +
// 200000.2` da `300000.30000000005` en JS, así que sin `.toFixed(2)` eso es lo
// que acaba impreso en el archivo con el que la contadora concilia. El fixture
// de arriba no servía: sus cifras sumaban exacto y la mutación era invisible.
const MESES_QUE_DRIFTAN = [
  mes({ mes: "2024-02-01", recibido: 100_000.1, recibido_sin_unidad: 0.01, pagos_sin_unidad: 1 }),
  mes({ mes: "2024-01-01", recibido: 200_000.2 }),
];
const CSV_DRIFT = csvDeCobranza(
  "Ahuehuetes",
  "2026-08-11",
  leerFiltros({}),
  MESES_QUE_DRIFTAN,
  [],
  reconciliar(MESES_QUE_DRIFTAN),
);
afirmar(
  "🚨 y ninguna cifra de la nota se escapa con más de dos decimales, aunque la " +
    "suma en JS drifte",
  !/# Reconciliación:.*\d\.\d{3,}/.test(CSV_DRIFT),
);

// ---------------------------------------------------------------------------
// Task 055 — totales y subtotales al pie
// ---------------------------------------------------------------------------
console.log("\n  Task 055. Totales y subtotales");

const MESES_055 = [
  mes({ mes: "2026-02-01", pagos: 2, programado: 300, recibido: 250.1, diferencia: -49.9 }),
  mes({ mes: "2026-01-01", pagos: 1, programado: 100, recibido: 100.2, diferencia: 0.2 }),
  mes({ mes: "2025-12-01", pagos: 3, programado: 0, recibido: 0.1, diferencia: 0.1 }),
];
igual(
  "el total suma pagos, programado, recibido y diferencia, al centavo (sin drift de JS)",
  { pagos: 6, programado: 400, recibido: 350.4, diferencia: -49.6 },
  totalDeMeses(MESES_055),
);
igual(
  "sin meses, el total es cero real",
  { pagos: 0, programado: 0, recibido: 0, diferencia: 0 },
  totalDeMeses([]),
);
igual(
  "subtotal por año, en el orden en que llegan los meses",
  [
    { anio: "2026", ultimoMes: "2026-01-01", total: { pagos: 3, programado: 400, recibido: 350.3, diferencia: -49.7 } },
    { anio: "2025", ultimoMes: "2025-12-01", total: { pagos: 3, programado: 0, recibido: 0.1, diferencia: 0.1 } },
  ],
  subtotalesPorAnio(MESES_055),
);
igual("un solo año no lleva subtotales (repetiría el total)", [], subtotalesPorAnio(MESES_055.slice(0, 2)));

const UNIDADES_055 = [
  unidad({ etiqueta: "PH-1", precio_lista: 13_000_000, cobrado: 100_000.1, por_cobrar: 12_899_999.9 }),
  unidad({ etiqueta: "PH-2", precio_lista: 12_175_000, cobrado: 8_698_751.96, por_cobrar: 3_476_248.04 }),
];
// El factory pone debia_a_hoy 500,000 y diferencia +100,000 por unidad: con
// dos unidades, debía 1,000,000 y adelanto 200,000. Se escriben explícitos para
// que la forma completa del total quede a la vista.
igual(
  "total de unidades: precio, cobrado y por cobrar al centavo",
  { precio_lista: 25_175_000, cobrado: 8_798_752.06, cobrado_especie: 0, por_cobrar: 16_376_247.94, sobrepagos: 0, debia_a_hoy: 1_000_000, atraso: 0, adelanto: 200_000 },
  totalDeUnidades(UNIDADES_055),
);
igual(
  "🚨 si una unidad no tiene precio, ese total es null — no una suma incompleta",
  { precio_lista: null, cobrado: 8_798_752.06, cobrado_especie: 0, por_cobrar: null, sobrepagos: 0, debia_a_hoy: 1_000_000, atraso: 0, adelanto: 200_000 },
  totalDeUnidades([
    UNIDADES_055[0],
    { ...UNIDADES_055[1], precio_lista: null, por_cobrar: null },
  ]),
);
igual(
  "🚨 un sobrepago NO resta de lo por cobrar de otras unidades: va aparte",
  { precio_lista: 22_000_000, cobrado: 19_000_000.5, cobrado_especie: 0, por_cobrar: 3_000_000, sobrepagos: 1_000_000.5, debia_a_hoy: 1_000_000, atraso: 0, adelanto: 200_000 },
  totalDeUnidades([
    unidad({ etiqueta: "A", precio_lista: 10_000_000, cobrado: 7_000_000, por_cobrar: 3_000_000 }),
    unidad({ etiqueta: "B", precio_lista: 12_000_000, cobrado: 12_000_000.5 + 1_000_000 - 1_000_000, por_cobrar: -1_000_000.5 }),
  ]),
);

// ---------------------------------------------------------------------------
// Task 057 — contrato vs pagado: debía a hoy, atraso y adelanto
// ---------------------------------------------------------------------------
console.log("\n  Task 057. Contrato vs pagado");

// Arrange: una atrasada, una adelantada, una al corriente y una sin plan.
const UNIDADES_057 = [
  unidad({ etiqueta: "PH-1", debia_a_hoy: 3_000_000.1, diferencia: -1_000_000.1 }),
  unidad({ etiqueta: "PH-2", debia_a_hoy: 2_000_000.2, diferencia: 250_000.2 }),
  unidad({ etiqueta: "201", debia_a_hoy: 500_000, diferencia: 0 }),
  unidad({ etiqueta: "PJ-02", estatus: "apartada", pactado_total: null, debia_a_hoy: null, diferencia: null, tiene_contrato: false }),
];
// Act
const T = totalDeUnidades(UNIDADES_057);
// Assert
igual(
  "🚨 el total de atraso SOLO suma unidades atrasadas, como cifra positiva — el " +
    "adelanto de PH-2 no tapa el atraso de PH-1",
  1_000_000.1,
  T.atraso,
);
igual("y el adelanto solo suma las adelantadas", 250_000.2, T.adelanto);
igual(
  "debía a hoy suma las que tienen plan, al centavo, y la que no tiene plan no " +
    "tumba la suma: su null es 'sin calendario cargado', no un dato que falte",
  5_500_000.3,
  T.debia_a_hoy,
);
igual(
  "🚨 si NINGUNA unidad tiene plan, debía a hoy es null —no cero— y atraso y " +
    "adelanto quedan en cero real",
  { debia_a_hoy: null, atraso: 0, adelanto: 0 },
  (({ debia_a_hoy, atraso, adelanto }) => ({ debia_a_hoy, atraso, adelanto }))(
    totalDeUnidades([UNIDADES_057[3], { ...UNIDADES_057[2], debia_a_hoy: null, diferencia: null }]),
  ),
);
igual("sin unidades, debía a hoy también es null", null, totalDeUnidades([]).debia_a_hoy);

igual("negativo → atraso", "atraso", claseDeDiferencia(-1_000_000.1));
igual("y negativo por centavos también", "atraso", claseDeDiferencia(-0.01));
igual("positivo → adelanto", "adelanto", claseDeDiferencia(250_000.2));
igual("cero → al corriente", "al_corriente", claseDeDiferencia(0));
igual(
  "y menos de medio centavo también: es ruido de redondeo, no un atraso",
  "al_corriente",
  claseDeDiferencia(-0.004),
);
igual(
  "null → sin plan: no se sabe, y no se pinta como al corriente",
  "sin_plan",
  claseDeDiferencia(null),
);

const CSV_057 = csvDeCobranza("Águilas", "2026-10-13", leerFiltros({}), [], UNIDADES_057, SIN_DESCUADRE);
const RENGLONES_057 = CSV_057.replace("\ufeff", "").split("\r\n");
afirmar(
  "el CSV trae las tres columnas nuevas en el encabezado",
  RENGLONES_057.includes(COLUMNAS_UNIDADES.join(",")) &&
    COLUMNAS_UNIDADES.join(",").includes("por_cobrar,tiene_contrato,debia_a_hoy,diferencia,avance_pct,cobrado_especie"),
);

// Migración 050: la columna "En especie".
const CON_ESPECIE = [
  unidad({ etiqueta: "E-1", cobrado: 400_000, cobrado_especie: 100_000, por_cobrar: 500_000 }),
  unidad({ etiqueta: "E-2" }),
];
afirmar("hayEspecie: con una unidad en especie, sí", hayEspecie(CON_ESPECIE));
afirmar("hayEspecie: sin especie, no se pinta la columna", !hayEspecie([unidad({ etiqueta: "E-3" })]));
igual("totalDeUnidades suma el especie aparte del cobrado en caja", [1_000_000, 100_000], [
  totalDeUnidades(CON_ESPECIE).cobrado,
  totalDeUnidades(CON_ESPECIE).cobrado_especie,
]);
igual(
  "🚨 el CSV siempre trae cobrado_especie, y no lo mezcla con cobrado",
  "E-1,Comprador,vendida,1,1000000,400000,500000,si,500000,100000,60,100000",
  csvDeCobranza("Águilas", "2026-10-13", leerFiltros({}), [], CON_ESPECIE, SIN_DESCUADRE)
    .replace("\ufeff", "").split("\r\n").find((l) => l.startsWith("E-1,")),
);
igual(
  "🚨 y en la fila: la atrasada lleva su diferencia con signo",
  "PH-1,Comprador,vendida,1,1000000,600000,400000,si,3000000.1,-1000000.1,60,0",
  RENGLONES_057.find((l) => l.startsWith("PH-1,")),
);
igual(
  "y la que no tiene plan ni contrato lleva 'no' y las dos celdas vacías, no cero",
  "PJ-02,Comprador,apartada,1,1000000,600000,400000,no,,,60,0",
  RENGLONES_057.find((l) => l.startsWith("PJ-02,")),
);

console.log(
  fallas === 0
    ? "\n  Todas las pruebas de cobranza pasan.\n"
    : `\n  ${fallas} falla(s).\n`,
);

if (fallas > 0) process.exitCode = 1;
