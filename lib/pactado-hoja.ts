import XLSX from "xlsx";

/**
 * Lectura de la hoja `Cobranza_Contrato` del tablero de Alberto — task 057.
 *
 * Lógica pura, sin conexión ni `server-only`: la usa el cargador
 * `lib/cargar-pactado-desde-hoja.ts` y la prueba `lib/pruebas-pactado-hoja.ts`.
 * Estas funciones deciden QUÉ entra como calendario pactado (qué unidad, qué
 * concepto, en qué orden), así que se prueban aparte del script que escribe.
 */

export const HOJA = "Cobranza_Contrato";

export type Concepto = "apartado" | "anticipo" | "mensualidad" | "finiquito" | "escrituracion" | "otro";
export type Renglon = {
  fila: number;
  etiqueta: string;
  concepto: Concepto;
  /** El texto crudo de la celda, para poder reportar lo que cayó en `otro`. */
  conceptoCrudo: string;
  monto: string;
  fecha: string;
};
export type Plan = Renglon & { numeroPago: number; businessKey: string };
export type Lectura = { renglones: Renglon[]; descartadas: number };

/** `PH-1` → `PH-01`, `PJ-3` → `PJ-03`, `201` (numérico) → `201`, `PH-03` → `PH-03`. */
export function etiquetaCanonica(cruda: unknown): string {
  const s = String(cruda).trim().replace(/\.0$/, "");
  const m = s.match(/^([A-Za-z]+)-?(\d+)$/);
  if (!m) return s;
  return `${m[1].toUpperCase()}-${m[2].padStart(2, "0")}`;
}

export function conceptoCanonico(crudo: unknown): Concepto {
  const s = String(crudo ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
  if (s.startsWith("apart")) return "apartado";
  if (s.startsWith("antic") || s.startsWith("depos") || s.startsWith("engan")) return "anticipo";
  if (s.startsWith("escrit")) return "escrituracion";
  if (s.startsWith("finiq")) return "finiquito";
  if (s.startsWith("mens") || s.startsWith("pago") || s.startsWith("mes")) return "mensualidad";
  return "otro";
}

export function fechaDeCelda(valor: unknown): string {
  if (typeof valor === "number") {
    const f = XLSX.SSF.parse_date_code(valor);
    return `${f.y}-${String(f.m).padStart(2, "0")}-${String(f.d).padStart(2, "0")}`;
  }
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}/.test(valor)) return valor.slice(0, 10);
  throw new Error(`Fecha ilegible: ${String(valor)}`);
}

/** A texto con dos decimales, sin pasar por float para sumar. */
export function montoDeCelda(valor: unknown, fila: number): string {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${HOJA} fila ${fila}: monto inválido "${String(valor)}"`);
  return (Math.round(n * 100) / 100).toFixed(2);
}

export const centavos = (monto: string): bigint => BigInt(monto.replace(".", ""));

/** `-15050n` → `-150.50`, no `-150.-50`: el signo va una sola vez, al frente. */
export function pesos(c: bigint): string {
  const abs = c < BigInt(0) ? -c : c;
  const texto = `${(abs / BigInt(100)).toLocaleString("en-US")}.${String(abs % BigInt(100)).padStart(2, "0")}`;
  return c < BigInt(0) ? `-${texto}` : texto;
}

/** Lee la hoja; cuenta (no esconde) las filas sin unidad o sin monto. */
export function leerHoja(libro: XLSX.WorkBook): Lectura {
  const ws = libro.Sheets[HOJA];
  if (!ws) throw new Error(`El archivo no trae la pestaña "${HOJA}".`);
  const filas = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null, raw: true });
  const conDatos = filas.map((f, i) => ({ f, fila: i + 2 })).filter(({ f }) => f.unidad !== null && f.monto !== null);
  return {
    descartadas: filas.length - conDatos.length,
    renglones: conDatos.map(({ f, fila }) => ({
      fila,
      etiqueta: etiquetaCanonica(f.unidad),
      concepto: conceptoCanonico(f.concepto),
      conceptoCrudo: String(f.concepto ?? ""),
      monto: montoDeCelda(f.monto, fila),
      fecha: fechaDeCelda(f.fecha_programada),
    })),
  };
}

/** Numera por unidad en orden de fecha (y fila, para desempatar). No muta la entrada. */
export function numerar(renglones: readonly Renglon[]): Plan[] {
  const porUnidad = new Map<string, Renglon[]>();
  for (const r of renglones) porUnidad.set(r.etiqueta, [...(porUnidad.get(r.etiqueta) ?? []), r]);
  const plan: Plan[] = [];
  for (const [etiqueta, lista] of porUnidad) {
    [...lista]
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.fila - b.fila)
      .forEach((r, i) => plan.push({ ...r, numeroPago: i + 1, businessKey: `plan:${etiqueta}:${i + 1}` }));
  }
  return plan;
}

/** Conteo por concepto canónico y los textos crudos que cayeron en `otro`. */
export function resumenDeConceptos(renglones: readonly Renglon[]): { porConcepto: Record<Concepto, number>; enOtro: string[] } {
  const porConcepto: Record<Concepto, number> = { apartado: 0, anticipo: 0, mensualidad: 0, finiquito: 0, escrituracion: 0, otro: 0 };
  const enOtro = new Set<string>();
  for (const r of renglones) {
    porConcepto[r.concepto] += 1;
    if (r.concepto === "otro") enOtro.add(r.conceptoCrudo);
  }
  return { porConcepto, enOtro: [...enOtro] };
}
