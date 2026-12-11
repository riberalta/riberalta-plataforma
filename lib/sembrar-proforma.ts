import "server-only";

import { readFileSync } from "node:fs";
import XLSX from "xlsx";
import { and, eq, inArray } from "drizzle-orm";

import { alcanceDeUsuarioId, insertarEn, seleccionarEn } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import {
  organizacionesInCanonico,
  proformaParametricoInCanonico,
  proyectosInCanonico,
  usuariosInCanonico,
} from "./db/schema.ts";
import { sumarDecimales } from "./ingesta/dinero.ts";

/**
 * Siembra la foto inicial de un proyecto en `canonico.proforma_parametrico`
 * — task 023, A.2.
 *
 *   npm run proforma:sembrar -- <ruta-al-excel> [proyecto-slug] [org-slug] [--version proforma|live] [--costo-obra-m2 N]
 *   npm run proforma:sembrar -- "$HOME/Downloads/Modelo Financiero Riberalta.xlsx" san_jeronimo riberalta --costo-obra-m2 22000
 *   npm run proforma:sembrar -- "$HOME/Downloads/Modelo Financiero Riberalta Aguilas.xlsx" rancho_las_aguilas riberalta --version live
 *   npm run proforma:sembrar -- "$HOME/Downloads/260810 Modelo - Aguilas 212.xlsx" rancho_las_aguilas riberalta --version base-max
 *   npm run proforma:sembrar -- "<Modelo Financiero Rubén Darío 71>.xlsx" ruben_dario_71 riberalta --version comite [--hoja "PROFORMA <fecha> COMITE AJUST"]
 *
 * 🚨 Task 051 (12-oct-2026): Manuel confirmó que la proforma de Águilas es la
 * pestaña "Base-Max Potencial" del modelo original (`260810 Modelo - Aguilas
 * 212.xlsx`), no `Inputs Live` ni `Inputs Proforma` (esta última es una
 * transcripción con diferencias: escrituración a la mitad, imprevistos y
 * comisiones con otra base). `--version base-max` lee esa pestaña tal cual;
 * es otro libro, sin Summary, así que tiene su propio lector.
 *
 * 🚨 Task 042 (12-oct-2026): el $22,000/m² de abajo era de San Jerónimo y
 * estaba metido en el código — corrido sobre Rancho Las Águilas habría bajado
 * su margen de ~23% a ~8%. Ahora es opt-in (`--costo-obra-m2`); sin la bandera
 * se usa el costo del archivo. San Jerónimo ya estaba sembrado con 22,000 y no
 * se re-siembra. `--version live` lee la columna "Live" del Summary e
 * `Inputs Live` (una fila más abajo que `Inputs Proforma`).
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ ES UN SCRIPT Y NO UNA SERVER ACTION — task 023 §4
 * ---------------------------------------------------------------------------
 * Es un evento raro (una vez por proyecto, al arrancar, no mes a mes) y no
 * pasa por `lib/ingesta/extractor.ts` ni `subirDocumento()`: no es un archivo
 * que la contadora suba desde la zona de carga. Mismo tipo de herramienta que
 * `lib/sembrar-perfil-mapeo.ts` o `db/aplicar.sh` — trabajo de operador de
 * confianza, fuera del ciclo petición-respuesta.
 *
 * A diferencia de `sembrar-perfil-mapeo.ts`, **`proforma_parametrico` SÍ es
 * `TablaAcotable`** (tiene `organizacion_id`/`proyecto_id`), así que este
 * script pasa por las puertas normales (`seleccionarEn()`/`insertarEn()`) en
 * vez del cliente crudo — solo necesita `alcanceDeUsuarioId()` para resolver
 * un `Alcance` sin sesión HTTP, el mismo mecanismo que ya documenta
 * `lib/db/alcance.ts` para exactamente este caso.
 *
 * ---------------------------------------------------------------------------
 * 🚨 Los valores NO son el crudo del archivo — decisión de Alex, 2-sep-2026
 * ---------------------------------------------------------------------------
 * `costoDirectoObra` usa $22,000/m² (punto medio del rango $21,000-$23,000/m²
 * que Alex recordó de la junta del 27-ago-2026 con Manuel) en vez de los
 * $18,694.50-$18,907.17/m² que trae el archivo — que están por DEBAJO del
 * rango real, no por encima. `utilidadNeta`/`margenPct` se repropagan con la
 * misma suma simple que usa `Summary!C18` (ver abajo); `tirProyecto`/
 * `tirObjetivo`/`moic` se dejan tal cual el archivo, sin ajustar, porque
 * dependen de una curva de dispersión mensual (`Inputs Proforma!T50`, una
 * distribución normal sobre ~30 meses) que este script no reimplementa.
 *
 * Detalle completo, incluida la fórmula real de cada celda que se lee aquí,
 * en `Desarrollo/ai_docs/tasks/023_proforma_parametrico.md` §1.3.
 *
 * ---------------------------------------------------------------------------
 * Idempotente por `unique(proyecto_id)`
 * ---------------------------------------------------------------------------
 * Es una foto, se sube una vez. Si ya existe una para este proyecto, el
 * script se detiene sin tocar nada — no hay `eliminarEn()` (brecha conocida,
 * ver `lib/ingesta/extractor.ts`) y no tiene sentido "actualizar" una foto
 * que por diseño no se edita. Para reemplazarla hay que borrarla a mano y
 * volver a correr esto — decisión explícita, no automática.
 */

/**
 * Dónde vive cada versión del underwriting en la plantilla del Modelo
 * Financiero AI. `columna` es la del Summary; las filas son del Development
 * Budget (B = concepto, D = importe) y `filaM2` la fila "Totals" (C = m²).
 */
const VERSIONES = {
  proforma: { hoja: "Inputs Proforma", columna: "C", desde: 92, hasta: 108, filaCostoDirecto: 99, filaM2: 88 },
  live: { hoja: "Inputs Live", columna: "F", desde: 93, hasta: 109, filaCostoDirecto: 100, filaM2: 89 },
} as const;

type Version = keyof typeof VERSIONES | "base-max" | "comite";

/** Pestaña por omisión de `--version comite` (RD71, task 066). Cambia de nombre con cada comité: `--hoja`. */
const HOJA_COMITE = "PROFORMA 29 Oct 26 COMITE AJUST";

/** Lo que se inserta en `proforma_parametrico`, salvo llaves y firma. */
type Cifras = {
  ingresosTotales: number;
  comisionesVenta: number;
  costoTerreno: number;
  costoDirectoObra: number;
  costosIndirectos: number;
  costosFinancieros: number;
  tirProyecto: number | null;
  tirObjetivo: number | null;
  moic: number | null;
  costoObraM2: number | null;
  precioM2Promedio: number;
  developmentBudget: Record<string, number>;
  notaMetodologia: string;
};

const BANDERAS = ["version", "costo-obra-m2", "hoja"] as const;

/** `--nombre valor` de la línea de comandos, o `undefined`. Sin valor, truena. */
function bandera(nombre: (typeof BANDERAS)[number]): string | undefined {
  const i = process.argv.indexOf(`--${nombre}`);
  if (i < 0) return undefined;
  const valor = process.argv[i + 1];
  if (valor === undefined || valor.startsWith("--")) throw new Error(`--${nombre} necesita un valor.`);
  return valor;
}

/** Un typo (`--costo-obra=22000`) no debe caer en silencio al costo del archivo. */
function exigirBanderasConocidas(): void {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith("--") && !BANDERAS.some((b) => arg === `--${b}`)) {
      throw new Error(`Bandera desconocida "${arg}". Conocidas: ${BANDERAS.map((b) => `--${b}`).join(", ")}.`);
    }
  }
}

function comoPesos(numero: number): string {
  return numero.toFixed(2);
}

/** El valor cacheado de una celda — sin seguir fórmulas, como `cifras-control-modelo-financiero-ai.ts`. */
function valorNumerico(hoja: XLSX.WorkSheet, direccion: string): number {
  const valor = hoja[direccion]?.v;
  if (typeof valor !== "number") {
    throw new Error(
      `"${direccion}" no tiene un valor numérico cacheado (¿el archivo se ` +
        `guardó sin abrir en Excel de verdad?). Valor leído: ${JSON.stringify(valor)}.`,
    );
  }
  return valor;
}

/** Plantilla del Modelo Financiero AI: Summary + `Inputs Proforma`/`Inputs Live`. */
function leerModeloFinancieroAi(
  libro: XLSX.WorkBook,
  archivoBase: string,
  version: keyof typeof VERSIONES,
  costoObraM2Forzado: number | null,
): Cifras {
  const v = VERSIONES[version];
  const resumen = libro.Sheets["Summary"];
  const inputsProforma = libro.Sheets[v.hoja];
  if (!resumen || !inputsProforma) {
    throw new Error(`"${archivoBase}" no tiene las hojas "Summary" e "${v.hoja}" — ¿es el archivo correcto?`);
  }
  const c = v.columna;

  const divisorMillones = valorNumerico(resumen, "C5");
  const m2Base = valorNumerico(inputsProforma, `C${v.filaM2}`);

  // Sin bandera, el costo de obra es el del archivo (Summary fila 15 y 36).
  const costoObraM2 = costoObraM2Forzado ?? valorNumerico(resumen, `${c}36`);
  const costoDirectoObra =
    costoObraM2Forzado === null
      ? valorNumerico(resumen, `${c}15`) * divisorMillones
      : -(costoObraM2Forzado * m2Base);

  // El Development Budget por concepto, con "Total Costo Directo
  // Construcción" reemplazado por el mismo ajuste de arriba — para que el
  // desglose no contradiga el total.
  const developmentBudget: Record<string, number> = {};
  for (let fila: number = v.desde; fila <= v.hasta; fila++) {
    const concepto = inputsProforma[`B${fila}`]?.v;
    if (typeof concepto !== "string" || !concepto.trim()) continue;
    const importe =
      fila === v.filaCostoDirecto && costoObraM2Forzado !== null
        ? -costoDirectoObra
        : valorNumerico(inputsProforma, `D${fila}`);
    developmentBudget[concepto.trim()] = Number(importe.toFixed(2));
  }
  developmentBudget["Total Development Budget"] = totalDe(developmentBudget);

  const notaMetodologia =
    costoObraM2Forzado === null
      ? `Fuente: "${archivoBase}", versión "${version}" (Summary columna ${c} y ${v.hoja}). ` +
        "Todas las cifras son las del archivo, sin ajustes; utilidad_neta/margen_pct con la " +
        `misma suma de Summary!${c}18. Task 042.`
      : `Fuente: "${archivoBase}" (Summary columna ${c} y ${v.hoja}). costo_directo_obra ` +
        `= $${costoObraM2Forzado.toLocaleString("es-MX")}/m² forzado por bandera × ` +
        `${m2Base.toLocaleString("es-MX")} m² — NO el $${valorNumerico(resumen, `${c}36`).toFixed(2)}/m² ` +
        `que trae el archivo. utilidad_neta/margen_pct repropagados con la suma de Summary!${c}18. ` +
        "tir_proyecto/tir_objetivo/moic son del archivo, sin ajustar. Detalle: task 023 §1.3.";

  return {
    ingresosTotales: valorNumerico(resumen, `${c}11`) * divisorMillones,
    comisionesVenta: valorNumerico(resumen, `${c}12`) * divisorMillones,
    costoTerreno: valorNumerico(resumen, `${c}14`) * divisorMillones,
    costoDirectoObra,
    costosIndirectos: valorNumerico(resumen, `${c}16`) * divisorMillones,
    costosFinancieros: valorNumerico(resumen, `${c}17`) * divisorMillones,
    tirProyecto: valorNumerico(resumen, `${c}27`),
    tirObjetivo: valorNumerico(resumen, `${c}28`),
    moic: valorNumerico(resumen, `${c}30`),
    costoObraM2,
    precioM2Promedio: valorNumerico(resumen, `${c}35`),
    developmentBudget,
    notaMetodologia,
  };
}

/**
 * Pestaña "Base-Max Potencial" del modelo original de Águilas (task 051). Los
 * rubros salen de la columna Egresos (K/L), que es la que suma
 * `L83` "Total egresos"; ingresos = `L88` "Total ingresos" (la lista de
 * precios), que es contra lo que la propia pestaña calcula `L86` "Utilidades
 * antes de Impuestos". Así la utilidad que queda aquí es la de la pestaña al
 * centavo. El terreno se aportó (LOI): su valor está en ingresos (unidades
 * que se entregan) y en costo (`L16`), como en la pestaña.
 */
function leerBaseMax(libro: XLSX.WorkBook, archivoBase: string): Cifras {
  const hoja = libro.Sheets["Base-Max Potencial"];
  if (!hoja) throw new Error(`"${archivoBase}" no tiene la pestaña "Base-Max Potencial".`);
  const celda = (direccion: string) => valorNumerico(hoja, direccion);

  const ingresosTotales = celda("L88");
  const comisiones = celda("L10");
  const terreno = celda("L20");
  const obra = celda("L38");
  const financieros = celda("L78");
  // Todo lo que L83 suma y no es comisión, terreno, obra ni gasto financiero:
  // dirección de obra, proyecto ejecutivo, trámites, generales, branding,
  // decoración de amenidades, fondo post venta, imprevistos, administración e
  // impuestos.
  const indirectos = celda("L41") + celda("L46") + celda("L50") + celda("L53") + celda("L57") +
    celda("L62") + celda("L65") + celda("L68") + celda("L71") + celda("L81");

  const totalEgresos = celda("L83");
  const sumaRubros = comisiones + terreno + obra + indirectos + financieros;
  if (Math.abs(sumaRubros - totalEgresos) > 0.01) {
    throw new Error(
      `Los rubros suman ${comoPesos(sumaRubros)} y "Total egresos" (L83) dice ` +
        `${comoPesos(totalEgresos)} — la pestaña cambió de forma.`,
    );
  }
  const utilidad = celda("L86");
  if (Math.abs(ingresosTotales - totalEgresos - utilidad) > 0.01) {
    throw new Error(`L88 − L83 no da L86 (${comoPesos(utilidad)}) — la pestaña cambió de forma.`);
  }

  const developmentBudget: Record<string, number> = {};
  for (let fila = 85; fila <= 101; fila++) {
    const concepto = hoja[`B${fila}`]?.v;
    if (typeof concepto !== "string" || !concepto.trim()) continue;
    developmentBudget[concepto.trim()] = Number(celda(`D${fila}`).toFixed(2));
  }
  developmentBudget["Total Development Budget"] = totalDe(developmentBudget);

  const notaMetodologia =
    `Fuente: "${archivoBase}", pestaña "Base-Max Potencial" (modelo inicial, confirmado por ` +
    "Manuel el 12-oct-2026). Terreno aportado (LOI): su valor ($" +
    `${celda("L16").toLocaleString("es-MX", { maximumFractionDigits: 0 })}) va en ingresos y en costo. ` +
    "Ingresos = L88 \"Total ingresos\" (lista de precios) y utilidad = L86, al centavo; la " +
    `pestaña muestra el margen sobre C15 ($${celda("C15").toLocaleString("es-MX", { maximumFractionDigits: 0 })}) ` +
    `= ${(celda("O86") * 100).toFixed(2)}%. TIR (Z140), MOIC (Z141) y costo/m² (L37) del archivo; ` +
    `ROI ${(celda("Z142") * 100).toFixed(2)}%. La pestaña no trae TIR objetivo. Task 051.`;

  return {
    ingresosTotales,
    comisionesVenta: -comisiones,
    costoTerreno: -terreno,
    costoDirectoObra: -obra,
    costosIndirectos: -indirectos,
    costosFinancieros: -financieros,
    tirProyecto: celda("Z140"),
    tirObjetivo: null,
    moic: celda("Z141"),
    costoObraM2: celda("L37"),
    precioM2Promedio: celda("C23"),
    developmentBudget,
    notaMetodologia,
  };
}

/**
 * Pestaña "PROFORMA <fecha> COMITE AJUST" del Modelo Financiero de Rubén Darío
 * 71 (task 066). Otro libro, sin Summary: el presupuesto del comité está en el
 * bloque "Egresos" (B = concepto, C = Presupuesto) entre "Terreno" y "Total
 * Egresos…", e ingresos y utilidad en el encabezado (E9, E11).
 *
 * Cada renglón se clasifica por su nombre, no por su número de fila: el comité
 * le cambia las notas al nombre ("(decremento $N mdp)") pero no el inicio. Un
 * concepto que no se reconoce detiene el script, igual que una suma que no
 * cuadra con "Total Egresos" — para no sembrar una foto a medias.
 *
 * "Préstamo en Proyectos y Desinversiones" se deja fuera: la propia pestaña lo
 * excluye de "Total Egresos" (no es costo del proyecto, es dinero prestado a
 * otros). La pestaña no trae TIR, TIR objetivo, MOIC ni costo de obra por m²
 * del escenario del comité: quedan vacíos, no se calculan aquí.
 */
function leerComite(libro: XLSX.WorkBook, archivoBase: string, nombreHoja: string): Cifras {
  const hoja = libro.Sheets[nombreHoja];
  if (!hoja) throw new Error(`"${archivoBase}" no tiene la pestaña "${nombreHoja}" (usa --hoja).`);
  const celda = (direccion: string) => valorNumerico(hoja, direccion);
  const texto = (direccion: string) => {
    const v = hoja[direccion]?.v;
    return typeof v === "string" ? v.trim() : "";
  };
  const exigirEtiqueta = (direccion: string, inicio: string) => {
    if (!texto(direccion).toLowerCase().startsWith(inicio.toLowerCase())) {
      throw new Error(
        `${direccion} dice "${texto(direccion)}" y se esperaba "${inicio}…" — la pestaña cambió de forma.`,
      );
    }
  };
  exigirEtiqueta("B9", "Ingresos Esperados");
  exigirEtiqueta("B11", "Utilidad Esperada");
  exigirEtiqueta("B52", "Egresos");
  exigirEtiqueta("C52", "Presupuesto");

  // De la fila 53 hasta la de "Total Egresos".
  let filaTotal = 0;
  for (let fila = 53; fila <= 90; fila++) {
    if (texto(`B${fila}`).toLowerCase().startsWith("total egresos")) {
      filaTotal = fila;
      break;
    }
  }
  if (!filaTotal) throw new Error(`No se encontró el renglón "Total Egresos" bajo B52.`);

  const RUBROS: [RegExp, keyof Cifras | "excluido"][] = [
    [/^terreno/i, "costoTerreno"],
    [/^construcci[oó]n/i, "costoDirectoObra"],
    [/^comisi[oó]n/i, "comisionesVenta"],
    [/^pr[eé]stamo/i, "excluido"],
    [/^(proyecto ejecutivo|tr[aá]mites|gastos generales|gastos de administraci[oó]n|decoraci[oó]n|branding|impuestos)/i, "costosIndirectos"],
  ];
  const suma = { costoTerreno: 0, costoDirectoObra: 0, comisionesVenta: 0, costosIndirectos: 0 };
  const developmentBudget: Record<string, number> = {};
  const excluidos: string[] = [];
  for (let fila = 53; fila < filaTotal; fila++) {
    const concepto = texto(`B${fila}`);
    if (!concepto) continue;
    const rubro = RUBROS.find(([patron]) => patron.test(concepto))?.[1];
    if (!rubro) throw new Error(`B${fila} "${concepto}" no es un concepto conocido — revisar la pestaña.`);
    const importe = celda(`C${fila}`);
    if (rubro === "excluido") {
      excluidos.push(`${concepto} (${comoPesos(importe)}, B${fila})`);
      continue;
    }
    suma[rubro as keyof typeof suma] += importe;
    developmentBudget[concepto] = Number(importe.toFixed(2));
  }
  developmentBudget["Total Development Budget"] = totalDe(developmentBudget);

  const totalEgresos = celda(`C${filaTotal}`);
  const sumaRubros = suma.costoTerreno + suma.costoDirectoObra + suma.comisionesVenta + suma.costosIndirectos;
  if (Math.abs(sumaRubros - totalEgresos) > 0.01) {
    throw new Error(
      `Los rubros suman ${comoPesos(sumaRubros)} y "Total Egresos" (C${filaTotal}) dice ` +
        `${comoPesos(totalEgresos)} — la pestaña cambió de forma.`,
    );
  }
  const ingresosTotales = celda("E9");
  const utilidad = celda("E11");
  if (Math.abs(ingresosTotales - totalEgresos - utilidad) > 0.01) {
    throw new Error(`E9 − C${filaTotal} no da E11 (${comoPesos(utilidad)}) — la pestaña cambió de forma.`);
  }

  exigirEtiqueta("B87", "$ por M2 Venta promedio");

  const notaMetodologia =
    `Fuente: "${archivoBase}", pestaña "${nombreHoja}" (proforma del comité). Ingresos = E9 ` +
    `"Ingresos Esperados" (incluye las unidades aportadas) y utilidad = E11, al centavo; los rubros ` +
    `son la columna Presupuesto (C53:C${filaTotal - 1}), que suman C${filaTotal} "Total Egresos". ` +
    `Obra = renglones "Construcción…"; indirectos = proyecto ejecutivo, trámites, gastos generales, ` +
    `administración, decoración, branding e impuestos. Fuera de la foto, como en la pestaña: ` +
    `${excluidos.join("; ") || "nada"}. Precio/m² = C87. La pestaña no trae TIR, MOIC ni costo de ` +
    "obra por m² de este escenario: quedan vacíos. Task 066.";

  return {
    ingresosTotales,
    comisionesVenta: -suma.comisionesVenta,
    costoTerreno: -suma.costoTerreno,
    costoDirectoObra: -suma.costoDirectoObra,
    costosIndirectos: -suma.costosIndirectos,
    costosFinancieros: 0,
    tirProyecto: null,
    tirObjetivo: null,
    moic: null,
    costoObraM2: null,
    precioM2Promedio: celda("C87"),
    developmentBudget,
    notaMetodologia,
  };
}

function totalDe(budget: Record<string, number>): number {
  return Number(
    Object.values(budget)
      .reduce((suma, valor) => suma + valor, 0)
      .toFixed(2),
  );
}

async function main(): Promise<void> {
  exigirBanderasConocidas();
  const posicionales = process.argv.slice(2).filter((a, i, todos) => !a.startsWith("--") && !todos[i - 1]?.startsWith("--"));
  const rutaArchivo = posicionales[0];
  const proyectoSlug = posicionales[1] ?? "san_jeronimo";
  const orgSlug = posicionales[2] ?? "riberalta";
  const version = (bandera("version") ?? "proforma") as Version;
  if (version !== "base-max" && version !== "comite" && !(version in VERSIONES)) {
    throw new Error(`--version "${version}" no existe (proforma | live | base-max | comite).`);
  }
  const banderaHoja = bandera("hoja");
  if (banderaHoja !== undefined && version !== "comite") {
    throw new Error("--hoja solo aplica a --version comite.");
  }
  const banderaCosto = bandera("costo-obra-m2");
  const costoObraM2Forzado = banderaCosto === undefined ? null : Number(banderaCosto);
  if (costoObraM2Forzado !== null && !(costoObraM2Forzado > 0)) {
    throw new Error(`--costo-obra-m2 "${banderaCosto}" no es un número positivo.`);
  }
  if ((version === "base-max" || version === "comite") && costoObraM2Forzado !== null) {
    throw new Error(`--costo-obra-m2 no aplica a --version ${version}: se usa la pestaña tal cual.`);
  }

  if (!rutaArchivo) {
    throw new Error(
      "Falta la ruta al Excel. Uso: npm run proforma:sembrar -- <ruta> [proyecto] [org]",
    );
  }

  const [org] = await db
    .select({ id: organizacionesInCanonico.id })
    .from(organizacionesInCanonico)
    .where(eq(organizacionesInCanonico.slug, orgSlug))
    .limit(1);
  if (!org) throw new Error(`No existe ninguna organización con slug "${orgSlug}".`);

  const [proyecto] = await db
    .select({ id: proyectosInCanonico.id })
    .from(proyectosInCanonico)
    .where(
      and(
        eq(proyectosInCanonico.organizacionId, org.id),
        eq(proyectosInCanonico.slug, proyectoSlug),
      ),
    )
    .limit(1);
  if (!proyecto) {
    throw new Error(`No existe ningún proyecto "${proyectoSlug}" en "${orgSlug}".`);
  }

  // Mismo criterio que `sembrar-perfil-mapeo.ts`: owner o admin, activo. No se
  // inventa un creador.
  //
  // 🐛 Corregido en el D.1 code review, 2-sep-2026: la primera versión no
  // filtraba por rol pese a decir que sí lo hacía — un `.limit(1)` sin
  // `orderBy` sobre "cualquier usuario activo" puede resolver a un `editor`
  // (que sí pasa `exigirRolQueEscribe()` y firmaría la foto sin ser quien
  // administra la organización) o a un `viewer`/`agente` (que revienta en
  // `insertarEn()` con un mensaje genérico en vez del error claro de abajo).
  // En San Jerónimo no se notó porque el primer usuario activo resultó ser el
  // `owner` — no es garantía para el siguiente proyecto.
  const [operador] = await db
    .select({ id: usuariosInCanonico.id, email: usuariosInCanonico.email })
    .from(usuariosInCanonico)
    .where(
      and(
        eq(usuariosInCanonico.organizacionId, org.id),
        inArray(usuariosInCanonico.rol, ["owner", "admin"]),
        eq(usuariosInCanonico.activo, true),
      ),
    )
    .limit(1);
  if (!operador) {
    throw new Error(
      `No hay ningún usuario "owner" o "admin" activo en "${orgSlug}" que pueda firmar el proforma.`,
    );
  }

  const alcance = await alcanceDeUsuarioId(operador.id);
  if (!alcance || !alcance.proyectoIds.includes(proyecto.id)) {
    throw new Error(
      `${operador.email} no alcanza el proyecto "${proyectoSlug}" — no se puede sembrar a su nombre.`,
    );
  }

  const yaExiste = await seleccionarEn(
    alcance,
    proformaParametricoInCanonico,
    eq(proformaParametricoInCanonico.proyectoId, proyecto.id),
  );
  if (yaExiste.length > 0) {
    console.log(
      `Ya existe una foto para "${proyectoSlug}" (id ${yaExiste[0]!.id}). ` +
        "No se toca — es una foto, no se re-siembra sola.",
    );
    return;
  }

  const libro = XLSX.read(readFileSync(rutaArchivo), { type: "buffer", cellFormula: false });
  const archivoBase = rutaArchivo.split("/").pop() ?? rutaArchivo;
  const cifras =
    version === "base-max"
      ? leerBaseMax(libro, archivoBase)
      : version === "comite"
        ? leerComite(libro, archivoBase, banderaHoja ?? HOJA_COMITE)
        : leerModeloFinancieroAi(libro, archivoBase, version, costoObraM2Forzado);

  // Suma simple, la MISMA fórmula que `Summary!C18` (y que `Base-Max
  // Potencial!L86`) — no la curva mensual, que este script no reimplementa.
  const utilidadNeta = sumarDecimales([
    comoPesos(cifras.ingresosTotales),
    comoPesos(cifras.comisionesVenta),
    comoPesos(cifras.costoTerreno),
    comoPesos(cifras.costoDirectoObra),
    comoPesos(cifras.costosIndirectos),
    comoPesos(cifras.costosFinancieros),
  ]);
  const margenPct = Number(utilidadNeta) / cifras.ingresosTotales;

  const [creada] = await insertarEn(alcance, proformaParametricoInCanonico, proyecto.id, {
    documentoId: null,
    ingresosTotales: comoPesos(cifras.ingresosTotales),
    comisionesVenta: comoPesos(cifras.comisionesVenta),
    costoTerreno: comoPesos(cifras.costoTerreno),
    costoDirectoObra: comoPesos(cifras.costoDirectoObra),
    costosIndirectos: comoPesos(cifras.costosIndirectos),
    costosFinancieros: comoPesos(cifras.costosFinancieros),
    utilidadNeta,
    margenPct: margenPct.toFixed(4),
    costoObraM2: cifras.costoObraM2 === null ? null : cifras.costoObraM2.toFixed(2),
    precioM2Promedio: cifras.precioM2Promedio.toFixed(2),
    tirProyecto: cifras.tirProyecto === null ? null : cifras.tirProyecto.toFixed(4),
    tirObjetivo: cifras.tirObjetivo === null ? null : cifras.tirObjetivo.toFixed(4),
    moic: cifras.moic === null ? null : cifras.moic.toFixed(4),
    developmentBudget: cifras.developmentBudget,
    notaMetodologia: cifras.notaMetodologia,
    creadoPor: operador.id,
  });

  console.log(`Proforma sembrado para "${proyectoSlug}" (id ${creada!.id}).`);
  console.log(`  ingresos_totales   = ${comoPesos(cifras.ingresosTotales)}`);
  console.log(`  costo_directo_obra = ${comoPesos(cifras.costoDirectoObra)}`);
  console.log(`  utilidad_neta      = ${utilidadNeta}`);
  console.log(`  margen_pct         = ${(margenPct * 100).toFixed(2)}%`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
