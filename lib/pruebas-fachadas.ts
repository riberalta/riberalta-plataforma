import { existsSync, readdirSync, readFileSync } from "node:fs";

import { esRutaDeMedio, normalizarClave, tieneCifra, validarGeometria } from "./fachada/geometria.ts";

/**
 * Las geometrías de fachada — task 066, Fase 6.
 *
 *   npm run pruebas:fachadas
 *
 * Sin base y sin red. Corre SIEMPRE sobre todos los `Desarrollo/plataforma/fachadas/*.json`
 * versionados (hoy, el ejemplo sintético): valida, revisa los textos libres y busca
 * claves comerciales. Si existe la geometría real de RD71 (no versionada, en
 * `salida/rd71/fachada/rd71.json`), corre además sus checks propios; si no, la omite
 * (es lo normal en CI).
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

const COMERCIALES = [
  "precio", "estatus", "status", "cliente", "comprador", "cobrado", "pagado", "saldo",
  "monto", "m2", "superficie", "contrato", "vendid", "disponible", "apartada", "aportada", "costo",
];
const PALABRAS = ["precio", "cliente", "comprador", "enganche", "apartado", "$"];

function clavesDe(v: unknown, salida: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => clavesDe(x, salida));
  else if (typeof v === "object" && v !== null) {
    for (const [k, x] of Object.entries(v)) {
      salida.push(k);
      clavesDe(x, salida);
    }
  }
  return salida;
}

function textosDe(v: unknown, salida: string[] = []): string[] {
  if (typeof v === "string") salida.push(v);
  else if (Array.isArray(v)) v.forEach((x) => textosDe(x, salida));
  else if (typeof v === "object" && v !== null) Object.values(v).forEach((x) => textosDe(x, salida));
  return salida;
}

function revisar(nombre: string, crudo: unknown, unidadesEsperadas?: number): void {
  console.log(`\n  ${nombre}`);
  const validada = validarGeometria(crudo);
  afirmar("pasa validarGeometria", validada.ok);
  if (!validada.ok) console.log(validada.errores.map((e) => `      ${e}`).join("\n"));

  if (validada.ok) {
    const g = validada.geometria;
    const claves = Object.keys(g.unidades);
    afirmar("sin claves repetidas al normalizar", new Set(claves.map(normalizarClave)).size === claves.length);
    if (unidadesEsperadas !== undefined) afirmar(`trae ${unidadesEsperadas} claves de unidad`, claves.length === unidadesEsperadas);
    const rutas = [
      g.medios?.portada,
      ...(g.medios?.galeria ?? []).map((x) => x.ruta),
      ...(g.medios?.vistas ?? []).map((v) => v.ruta),
    ].filter((r): r is string => typeof r === "string");
    afirmar("todas las rutas de medios pasan esRutaDeMedio", rutas.every(esRutaDeMedio));
    afirmar("la portada es una de las vistas", g.medios?.portada === undefined || (g.medios.vistas ?? []).some((v) => v.ruta === g.medios?.portada));
  }

  // Independiente del validador. Las claves de unidad son etiquetas, no nombres de campo.
  const campos = clavesDe(crudo).filter((k) => COMERCIALES.some((c) => k.toLowerCase().includes(c)));
  afirmar(`sin campos comerciales en ningún nivel${campos.length ? ` (hay: ${campos.join(", ")})` : ""}`, campos.length === 0);
  const textos = textosDe(crudo);
  afirmar("hay textos libres que revisar", textos.length > 0);
  afirmar("ningún texto trae cifras (tieneCifra)", textos.filter(tieneCifra).length === 0);
  afirmar("ningún texto trae palabras comerciales", textos.filter((t) => PALABRAS.some((w) => t.toLowerCase().includes(w))).length === 0);
}

const CARPETA = "Desarrollo/plataforma/fachadas";
const versionados = readdirSync(CARPETA).filter((f) => f.endsWith(".json"));
afirmar("hay al menos una geometría versionada", versionados.length > 0);
// Solo plantillas sintéticas: las geometrías reales viven en salida/<proyecto>/fachada/ (no versionado).
afirmar("en fachadas/ solo hay ejemplo-*.json (las geometrías reales no se versionan)", versionados.every((f) => /^ejemplo-[a-z0-9-]+\.json$/.test(f)));
for (const f of versionados) revisar(`${CARPETA}/${f}`, JSON.parse(readFileSync(`${CARPETA}/${f}`, "utf8")));

const RD71 = "Desarrollo/plataforma/salida/rd71/fachada/rd71.json";
if (existsSync(RD71)) revisar(`RD71 (no versionada)`, JSON.parse(readFileSync(RD71, "utf8")), 37);
else console.log("\n  RD71: omitido: geometría real no presente (normal en CI)");

console.log(fallas === 0 ? "\n  Las geometrías de fachada pasan todas las pruebas.\n" : `\n  ${fallas} falla(s).\n`);
if (fallas > 0) process.exitCode = 1;
