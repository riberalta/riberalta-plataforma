import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  extraerCifrasControlSemanal,
  llaveSubpartida,
} from "./ingesta/cifras-control-gastos-semanal.ts";
import { sumarDecimales } from "./ingesta/dinero.ts";
import { verificarLayout } from "./ingesta/firma-layout.ts";
import { leerLibro, type Celda, type Libro } from "./ingesta/libro.ts";
import { mapearGastosSemanal } from "./ingesta/mapeo-gastos-semanal.ts";
import type { PerfilMapeo } from "./ingesta/perfil.ts";

/**
 * El intérprete de `gastos_semanal_v1` — task 040 Fases A y B.
 *
 *   npm run pruebas:mapeo-gastos-semanal
 *
 * Dos bloques:
 *   1. Libros armados en memoria — sin archivos, corre en CI. Una regla por
 *      caso: las cuatro respuestas de Manuel del 28-sep-2026 convertidas en
 *      dudas que bloquean.
 *   2. Los tres .xlsx de `generar_gastos_semanal.py`, si existen (están en
 *      .gitignore, regla 7) — reconciliación exacta contra `Flujo Mensual`.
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

const RAIZ = join(import.meta.dirname, "..");
const PERFILES = join(RAIZ, "Desarrollo/plataforma/ingesta/mapping_profiles");
const semanal = JSON.parse(
  readFileSync(join(PERFILES, "gastos_semanal_v1.json"), "utf-8"),
) as PerfilMapeo;
const general = JSON.parse(
  readFileSync(join(PERFILES, "modelo_financiero_ai_v1.json"), "utf-8"),
) as PerfilMapeo;

const HOY = "2026-09-28";
const ENCABEZADO = [
  null, "N°", "Proveedor o Destinatario", "Concepto", "Partida Presupuestal", "Sub Partida",
  "Monto", "IVA", "Total Pago", "Fecha de Pago", "Forma de Pago", "Datos Bancarios",
  "Fuente de Pago", "Factura", "Fecha", "Folio",
] as const;

type Renglon = Partial<Record<(typeof ENCABEZADO)[number] & string, Celda>>;

function renglon(sobre: Renglon = {}): Renglon {
  return {
    "N°": 1,
    "Proveedor o Destinatario": "Constructora Andamio",
    Concepto: "Estimación 1",
    "Partida Presupuestal": "Obra",
    "Sub Partida": "Costo Directo Construcción",
    Monto: 1000,
    IVA: 160,
    "Total Pago": 1160,
    "Fecha de Pago": new Date(Date.UTC(2026, 8, 1)),
    "Forma de Pago": "Transferencia",
    "Datos Bancarios": "Fideicomiso 10395",
    "Fuente de Pago": "Capital",
    Factura: "Sí",
    Folio: "SJ14-0001",
    ...sobre,
  };
}

function libroCon(renglones: readonly Renglon[]): Libro {
  const filas: Celda[][] = [
    [null, null, "⚠ Empieza por el Proveedor"],
    [],
    [null, "Resumen de Pagos"],
    [...ENCABEZADO],
    ...renglones.map((r) => ENCABEZADO.map((col) => (col ? (r[col] ?? null) : null))),
    [null, "#VALUE!"],
  ];
  return {
    formato: "xlsx",
    hojas: [
      { nombre: "Conglomerado de Gastos ", filas },
      { nombre: "Proveedores", filas: [] },
      { nombre: "Flujo Mensual", filas: [] },
    ],
  };
}

// ---------------------------------------------------------------------------
console.log("\n1. Reglas del formato semanal, en memoria\n");

{
  const [r] = mapearGastosSemanal(libroCon([renglon()]), semanal, HOY);
  afirmar("un renglón sano llega completo", r?.completo === true, r?.motivoDuda ?? "");
  afirmar("la llave es gastos-semanal:{Folio}", r?.businessKey === "gastos-semanal:SJ14-0001");
  afirmar("monto = Total Pago, no Monto", r?.propuesta?.monto === "1160.00");
  afirmar("concepto = Concepto (texto propio)", r?.propuesta?.concepto === "Estimación 1");
  afirmar(
    "Sub Partida viaja como partida hija",
    r?.propuesta?.subpartida?.nombre === "Costo Directo Construcción" &&
      r?.propuesta?.partida.nombre === "Obra",
  );
  afirmar("IVA, Fuente de Pago y Factura se guardan", r?.propuesta?.iva === "160.00" &&
    r?.propuesta?.fuentePago === "Capital" && r?.propuesta?.conFactura === true);
  afirmar("fecha nativa de Excel → AAAA-MM-DD", r?.propuesta?.fecha === "2026-09-01");
}

{
  const salida = mapearGastosSemanal(libroCon([renglon()]), semanal, HOY);
  afirmar("la fila del #VALUE! bajo el último dato se descarta", salida.length === 1);
}

{
  const [r] = mapearGastosSemanal(
    libroCon([renglon({ "Fecha de Pago": new Date(Date.UTC(2026, 9, 8)) })]),
    semanal,
    HOY,
  );
  afirmar(
    "solo pagos realizados: fecha futura = duda",
    r?.completo === false && /posterior a hoy/.test(r?.motivoDuda ?? ""),
    r?.motivoDuda ?? "",
  );
}

{
  const [r] = mapearGastosSemanal(
    libroCon([renglon({ "Fecha de Pago": new Date(Date.UTC(2026, 8, 28)) })]),
    semanal,
    HOY,
  );
  afirmar("un pago de hoy mismo es realizado, no futuro", r?.completo === true, r?.motivoDuda ?? "");
}

{
  const salida = mapearGastosSemanal(
    libroCon([renglon(), renglon({ "N°": 2 })]),
    semanal,
    HOY,
  );
  afirmar(
    "un depósito que paga dos renglones: FOLIO/1 y FOLIO/2, sin bloquear",
    salida.length === 2 &&
      salida.every((r) => r.completo) &&
      salida[0]?.businessKey === "gastos-semanal:SJ14-0001/1" &&
      salida[1]?.businessKey === "gastos-semanal:SJ14-0001/2",
    salida.map((r) => `${r.businessKey} ${r.motivoDuda ?? ""}`).join(" | "),
  );
}

{
  const [r] = mapearGastosSemanal(libroCon([renglon({ Folio: null, "N°": 7 })]), semanal, HOY);
  afirmar(
    "sin folio: la llave es el N° y el renglón pasa",
    r?.completo === true && r?.businessKey === "gastos-semanal:n7",
    `${r?.businessKey} ${r?.motivoDuda ?? ""}`,
  );
}

{
  const [r] = mapearGastosSemanal(libroCon([renglon({ Folio: null, "N°": null })]), semanal, HOY);
  afirmar(
    "sin folio ni N° pero con monto: incompleto, sin llave",
    r?.completo === false && r?.propuesta === null && r?.businessKey === null,
  );
}

{
  const salida = mapearGastosSemanal(
    libroCon([renglon({ Folio: null }), renglon({ Folio: null })]),
    semanal,
    HOY,
  );
  afirmar(
    "sin folio y con N° repetido: duda (uno pisaría al otro)",
    salida.some((r) => !r.completo && /se repite/.test(r.motivoDuda ?? "")),
  );
}

{
  const [r] = mapearGastosSemanal(libroCon([renglon({ Folio: 17 })]), semanal, HOY);
  afirmar("un folio numérico se lee sin decimales", r?.businessKey === "gastos-semanal:17");
}

{
  const [r] = mapearGastosSemanal(libroCon([renglon({ IVA: 100 })]), semanal, HOY);
  afirmar("Monto + IVA ≠ Total Pago = duda", r?.completo === false && /no da Total Pago/.test(r?.motivoDuda ?? ""));
}

{
  const [r] = mapearGastosSemanal(
    libroCon([renglon({ "Proveedor o Destinatario": null, "Partida Presupuestal": "Estudios y Proyectos" })]),
    semanal,
    HOY,
  );
  afirmar(
    "§3.6: 'Estudios y Proyectos' (con espacios) sí exige proveedor",
    r?.completo === false && /exige proveedor/.test(r?.motivoDuda ?? ""),
    r?.motivoDuda ?? "",
  );
}

{
  const [r] = mapearGastosSemanal(
    libroCon([renglon({ "Fuente de Pago": "Préstamo Ahuehuetes" })]),
    semanal,
    HOY,
  );
  afirmar(
    "préstamo de otro proyecto: se guarda tal cual y no bloquea",
    r?.completo === true && r?.propuesta?.fuentePago === "Préstamo Ahuehuetes",
  );
}

{
  const [r] = mapearGastosSemanal(libroCon([renglon({ Factura: "Tal vez" })]), semanal, HOY);
  afirmar("Factura fuera de Sí/No = duda", r?.completo === false);
}

{
  const libro = libroCon([renglon()]);
  afirmar("la firma del semanal reconoce el formato", verificarLayout(libro, semanal).ok);
  afirmar("la firma del archivo general NO lo reconoce (perfiles disjuntos)", !verificarLayout(libro, general).ok);
}

{
  const sinFolio: Libro = {
    ...libroCon([renglon()]),
    hojas: libroCon([renglon()]).hojas.map((h) =>
      h.nombre === "Conglomerado de Gastos "
        ? { ...h, filas: h.filas.map((f, i) => (i === 3 ? f.slice(0, -1) : f)) }
        : h,
    ),
  };
  afirmar(
    "sin columna Folio el archivo SÍ se reconoce (formato actual del cliente)",
    verificarLayout(sinFolio, semanal).ok,
  );
}

// ---------------------------------------------------------------------------
console.log("\n2. Fixtures de generar_gastos_semanal.py\n");

const FIXTURES = join(RAIZ, "Desarrollo/plataforma/ingesta/pruebas_fixtures/gastos_semanal");

function cargar(nombre: string): Libro | null {
  const ruta = join(FIXTURES, nombre);
  if (!existsSync(ruta)) return null;
  return leerLibro(new Uint8Array(readFileSync(ruta)), nombre);
}

const esperados = [
  { archivo: "Gastos Semanal - Semana 1.xlsx", renglones: 40, total: "147529080.00" },
  { archivo: "Gastos Semanal - Semana 2.xlsx", renglones: 44, total: "187011080.00" },
  { archivo: "Gastos Semanal - Semana 3.xlsx", renglones: 43, total: "179819080.00" },
];

for (const esperado of esperados) {
  const libro = cargar(esperado.archivo);
  if (!libro) {
    console.log(`  ⊘ ${esperado.archivo} — no existe; corre generar_gastos_semanal.py`);
    continue;
  }
  const salida = mapearGastosSemanal(libro, semanal, HOY);
  const dudas = salida.filter((r) => !r.completo);
  const suma = sumarDecimales(salida.map((r) => r.propuesta?.monto ?? "0.00"));
  const control = extraerCifrasControlSemanal(libro);

  afirmar(`${esperado.archivo}: firma reconocida`, verificarLayout(libro, semanal).ok);
  afirmar(
    `${esperado.archivo}: ${esperado.renglones} renglones, 0 dudas`,
    salida.length === esperado.renglones && dudas.length === 0,
    `leídos=${salida.length} dudas=${dudas.map((d) => d.motivoDuda).join(" | ")}`,
  );
  afirmar(
    `${esperado.archivo}: suma = GRAN TOTAL de Flujo Mensual ($${esperado.total})`,
    suma === esperado.total && control.egresosTotales === esperado.total,
    `suma=${suma} control=${control.egresosTotales}`,
  );

  const porSub = new Map<string, string[]>();
  for (const r of salida) {
    const llave = llaveSubpartida(r.propuesta!.partida.nombre, r.propuesta!.subpartida!.nombre);
    porSub.set(llave, [...(porSub.get(llave) ?? []), r.propuesta!.monto]);
  }
  const desviaciones = [...control.porSubpartida].filter(
    ([llave, total]) => sumarDecimales(porSub.get(llave) ?? []) !== total,
  );
  afirmar(
    `${esperado.archivo}: cero desviaciones por partida/subpartida`,
    desviaciones.length === 0,
    desviaciones.map(([k, v]) => `${k}: control ${v}`).join(" | "),
  );
}

const muestra = join(homedir(), "Downloads/Archivo de gastos.xlsx");
if (existsSync(muestra)) {
  const libro = leerLibro(new Uint8Array(readFileSync(muestra)), "Archivo de gastos.xlsx");
  const salida = mapearGastosSemanal(libro, semanal, HOY);
  afirmar(
    "el archivo de muestra de Manuel se reconoce tal cual (44 renglones, llave por N°)",
    verificarLayout(libro, semanal).ok &&
      salida.length === 44 &&
      salida.every((r) => r.businessKey?.startsWith("gastos-semanal:n")),
  );
  afirmar(
    "…y sus 44 fechas futuras se detienen (solo pagos realizados)",
    salida.every((r) => !r.completo && /posterior a hoy/.test(r.motivoDuda ?? "")),
  );
} else {
  console.log("  ⊘ archivo de muestra de Manuel — no está en ~/Downloads");
}

console.log(fallas === 0 ? "\n✓ Todo en verde\n" : `\n✗ ${fallas} falla(s)\n`);
process.exit(fallas === 0 ? 0 : 1);
