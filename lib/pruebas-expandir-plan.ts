import { validarExtraccion, type TerminosVenta } from "./documentos-libres/esquemas.ts";
import { expandirPlan, fechaDeSerie } from "./documentos-libres/expandir.ts";

/**
 * Pruebas de la expansión de términos a calendario — task 062 §3.2 (3).
 *
 *   npm run pruebas:expandir-plan
 *
 * Sin conexión. La aritmética del plan es código (regla 1): aquí se fija que
 * el reparto sea exacto al centavo, que el último pago absorba el redondeo y
 * que un descuadre se diga en vez de corregirse en silencio.
 */

let fallas = 0;

function igual(descripcion: string, esperado: unknown, real: unknown): void {
  if (JSON.stringify(esperado) === JSON.stringify(real)) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
  console.log(`      esperado ${JSON.stringify(esperado)}, real ${JSON.stringify(real)}`);
}

const c = (valor: string) => ({ valor, pagina: 1, cita: null });

function venta(parcial: Record<string, unknown>): TerminosVenta {
  return validarExtraccion({
    tipo: "venta",
    resumen: "",
    venta: { unidad: null, compradores: [], precio: null, fechaFirma: null, pagos: [], series: [], ...parcial },
    obra: null,
  }).venta!;
}

console.log("\nExpansión de términos a plan de pagos (task 062)\n");

console.log("  1. Fechas de una serie");
igual("último día hábil de dic-2025 (miércoles 31)", "2025-12-31", fechaDeSerie("2025-12", 0, "ultimo_habil", null));
igual("último día hábil de ene-2026 (sáb 31 → vie 30)", "2026-01-30", fechaDeSerie("2025-12", 1, "ultimo_habil", null));
igual("último día hábil de may-2026 (dom 31 → vie 29)", "2026-05-29", fechaDeSerie("2025-12", 5, "ultimo_habil", null));
igual("último día de feb-2028 (bisiesto)", "2028-02-29", fechaDeSerie("2028-02", 0, "ultimo", null));
igual("día fijo 31 en febrero cae al 28", "2026-02-28", fechaDeSerie("2026-01", 1, "fijo", 31));
igual("cruza el año", "2027-01-31", fechaDeSerie("2026-12", 1, "ultimo", null));
igual("mes ilegible", null, fechaDeSerie("dic-2025", 0, "ultimo", null));

console.log("  2. Reparto exacto");
const iguales = expandirPlan(venta({
  series: [{ concepto: "mensualidad", numero: c("24"), montoCada: c("350625.00"), montoTotal: c("8415000.00"), primerMes: c("2025-12"), dia: "ultimo_habil", diaFijo: null }],
}));
igual("24 pagos", 24, iguales.pagos.length);
igual("suman exacto", "8415000.00", iguales.total);
igual("sin problemas", [], iguales.problemas);

const conRedondeo = expandirPlan(venta({
  series: [{ concepto: "mensualidad", numero: c("3"), montoCada: null, montoTotal: c("100.00"), primerMes: c("2026-01"), dia: "ultimo", diaFijo: null }],
}));
igual("100 / 3: 33.33, 33.33 y el último absorbe 33.34", ["33.33", "33.33", "33.34"], conRedondeo.pagos.map((p) => p.monto));
igual("y suman 100.00 exacto", "100.00", conRedondeo.total);

console.log("  3. 🚨 Descuadres que se dicen, no se corrigen");
const serieMal = expandirPlan(venta({
  series: [{ concepto: "mensualidad", numero: c("24"), montoCada: c("350625.00"), montoTotal: c("8400000.00"), primerMes: c("2025-12"), dia: "ultimo", diaFijo: null }],
}));
igual("24 × 350,625 ≠ 8,400,000: serie_no_cuadra", "serie_no_cuadra", serieMal.problemas[0]?.tipo);
igual("y se usa lo que dice cada pago (no se reparte el total)", "8415000.00", serieMal.total);

const planMal = expandirPlan(venta({
  precio: c("1000.00"),
  pagos: [{ concepto: "anticipo", monto: c("300.00"), fecha: c("2026-01-15"), evento: null }],
  series: [{ concepto: "mensualidad", numero: c("2"), montoCada: c("300.00"), montoTotal: null, primerMes: c("2026-02"), dia: "ultimo", diaFijo: null }],
}));
igual("300 + 2×300 = 900 ≠ 1000: plan_no_cuadra con su diferencia", { tipo: "plan_no_cuadra", total: "900.00", precio: "1000.00", diferencia: "-100.00" }, planMal.problemas[0]);

console.log("  4. Orden y numeración");
const mezcla = expandirPlan(venta({
  fechaFirma: c("2025-11-15"),
  pagos: [
    { concepto: "finiquito", monto: c("50.00"), fecha: null, evento: "escritura" },
    { concepto: "anticipo", monto: c("10.00"), fecha: null, evento: "firma" },
  ],
  series: [{ concepto: "mensualidad", numero: c("2"), montoCada: c("20.00"), montoTotal: null, primerMes: c("2025-12"), dia: "ultimo", diaFijo: null }],
}), { "pago:0": "2027-06-30" });
igual("por fecha: anticipo (firma), dos mensualidades, finiquito", ["anticipo", "mensualidad", "mensualidad", "finiquito"], mezcla.pagos.map((p) => p.concepto));
igual("numerados 1..4", [1, 2, 3, 4], mezcla.pagos.map((p) => p.numero));
igual("el anticipo 'a la firma' toma la fecha de firma", "2025-11-15", mezcla.pagos[0]?.fecha);

const sinFecha = expandirPlan(venta({ pagos: [{ concepto: "finiquito", monto: c("50.00"), fecha: null, evento: "entrega" }] }));
igual("sin fecha ni asignación: fecha_por_definir", ["fecha_por_definir", null], [sinFecha.problemas[0]?.tipo, sinFecha.pagos[0]?.fecha]);

console.log("  5. Entradas malas");
igual("sin pagos", "sin_pagos", expandirPlan(venta({})).problemas[0]?.tipo);
igual("número de pagos ilegible", "numero_ilegible", expandirPlan(venta({
  series: [{ concepto: "mensualidad", numero: c("veinticuatro"), montoCada: c("1.00"), montoTotal: null, primerMes: c("2025-12"), dia: "ultimo", diaFijo: null }],
})).problemas[0]?.tipo);
igual("monto con tres decimales es ilegible (no se redondea en silencio)", "monto_ilegible", expandirPlan(venta({
  pagos: [{ concepto: "anticipo", monto: c("100.999"), fecha: c("2026-01-01"), evento: null }],
})).problemas[0]?.tipo);

console.log("  6. Periodicidad (task 064)");
igual("trimestral: el pago 1 cae tres meses después", "2026-05-29", fechaDeSerie("2026-02", 1, "ultimo_habil", null, 3));
igual("trimestral cruza el año", "2027-02-26", fechaDeSerie("2026-02", 4, "ultimo_habil", null, 3));
igual("bimestral", "2026-03-31", fechaDeSerie("2026-01", 1, "ultimo", null, 2));
igual("semestral con día fijo", "2026-07-15", fechaDeSerie("2026-01", 1, "fijo", 15, 6));
igual("sin periodicidad sigue siendo mensual", "2026-02-27", fechaDeSerie("2026-01", 1, "ultimo_habil", null));
const aguilas = expandirPlan(venta({
  series: [{
    concepto: "mensualidad",
    numero: { valor: "8", pagina: 2, cita: null },
    montoCada: { valor: "500000.00", pagina: 2, cita: null },
    montoTotal: null,
    primerMes: { valor: "2026-02", pagina: 2, cita: null },
    dia: "ultimo_habil",
    diaFijo: 0,
    periodicidad: "trimestral",
  }],
}));
igual("Águilas: 8 pagos trimestrales de feb-2026 a nov-2027", ["2026-02-27", "2026-05-29", "2026-08-31", "2026-11-30", "2027-02-26", "2027-05-31", "2027-08-31", "2027-11-30"], aguilas.pagos.map((p) => p.fecha));
const vieja = expandirPlan(venta({
  series: [{ concepto: "mensualidad", numero: { valor: "2", pagina: 1, cita: null }, montoCada: { valor: "1.00", pagina: 1, cita: null }, montoTotal: null, primerMes: { valor: "2026-01", pagina: 1, cita: null }, dia: "ultimo", diaFijo: 0 }],
}));
igual("una serie sin el campo (corrida vieja) se valida como mensual", ["2026-01-31", "2026-02-28"], vieja.pagos.map((p) => p.fecha));
igual("periodicidad inventada por el modelo cae a mensual", "mensual", venta({ series: [{ concepto: "mensualidad", numero: { valor: "2", pagina: 1, cita: "" }, montoCada: { valor: "1", pagina: 1, cita: "" }, montoTotal: null, primerMes: { valor: "2026-01", pagina: 1, cita: "" }, dia: "ultimo", diaFijo: 0, periodicidad: "quincenal" }] }).series[0]?.periodicidad);

console.log(fallas === 0 ? "\n  Todo en verde.\n" : `\n  ${fallas} falla(s).\n`);
process.exit(fallas === 0 ? 0 : 1);
