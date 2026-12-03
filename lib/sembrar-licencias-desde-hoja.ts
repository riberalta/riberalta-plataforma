import "server-only";

import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { eq } from "drizzle-orm";
import XLSX from "xlsx";

import { actualizarEn, insertarEn, seleccionarEn } from "./db/alcance.ts";
import { licenciasInCanonico } from "./db/schema.ts";
import { fechaDeCelda } from "./pactado-hoja.ts";
import { proyectoPorSlug, resolverOperacion } from "./sembrar-comun.ts";

/**
 * Siembra o actualiza las licencias y permisos de un proyecto desde la hoja
 * `Permisos` del tablero de Alberto (`RiberAlta_BaseDatos_Aguilas_*.xlsx`) —
 * pedido de Alex del 13-oct-2026 ("ponerlas igual que el sheets").
 *
 *   npm run licencias:sembrar -- <archivo.xlsx> <proyecto_slug> [--aplicar]
 *
 * Columnas de la hoja: permiso, estatus, fecha_obtencion_estimada,
 * fecha_vencimiento, fecha_obtenido_real, responsable, nota.
 *
 * Mapeo al enum `canonico.estatus_licencia`:
 *   Obtenido   → vigente   (la vista `v_licencias_alerta` decide por_vencer /
 *                           vencida contra `current_date`; no se declara aquí)
 *   En tramite → en_tramite
 *   Pendiente  → no_iniciado
 * La fecha estimada de obtención no tiene columna en `licencias`: va a `nota`.
 * `recordatorio_dias` = 30, que es "un mes antes" (lo que Alex quiere que
 * avise seguimiento). `responsable_id` queda null: la hoja no trae usuarios.
 *
 * Idempotente por nombre dentro del proyecto: si ya existe una licencia con
 * el mismo `nombre`, se ACTUALIZA (estatus, fechas, nota); si no, se inserta.
 * No borra las que la hoja ya no traiga. `licencias` no es bitemporal.
 *
 * ⚠️ "Igual que el sheets" es literal: la hoja manda. Una fecha o nota
 * corregida a mano en la app se sobrescribe con lo que diga la hoja (y si la
 * hoja no trae nota, queda la generada o null). Nombres repetidos en la hoja
 * o en la base abortan: el empate por nombre dejaría de converger.
 */

const HOJA = "Permisos";
const RECORDATORIO_DIAS = 30;

type Estatus = "no_iniciado" | "en_tramite" | "vigente" | "por_vencer" | "vencida" | "no_aplica";
type Fila = {
  fila: number;
  nombre: string;
  estatus: Estatus;
  estatusCrudo: string;
  fechaObtencion: string | null;
  fechaVencimiento: string | null;
  fechaEstimada: string | null;
  nota: string | null;
};

function normalizar(s: unknown): string {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function estatusCanonico(crudo: unknown): Estatus | null {
  const s = normalizar(crudo);
  if (s.startsWith("obten") || s === "vigente") return "vigente";
  if (s.startsWith("en tram") || s.startsWith("tram")) return "en_tramite";
  if (s.startsWith("pend") || s.startsWith("no inic")) return "no_iniciado";
  if (s.startsWith("venc")) return "vencida";
  if (s.startsWith("no apl")) return "no_aplica";
  return null;
}

function fechaONull(valor: unknown): string | null {
  if (valor === null || valor === undefined || String(valor).trim() === "") return null;
  return fechaDeCelda(valor);
}

function leer(libro: XLSX.WorkBook): Fila[] {
  const ws = libro.Sheets[HOJA];
  if (!ws) throw new Error(`El archivo no trae la pestaña "${HOJA}".`);
  const filas = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null, raw: true });
  return filas
    .map((f, i) => ({ f, fila: i + 2 }))
    .filter(({ f }) => f.permiso !== null && String(f.permiso).trim() !== "")
    .map(({ f, fila }) => {
      const estatus = estatusCanonico(f.estatus);
      if (!estatus) throw new Error(`${HOJA} fila ${fila}: estatus desconocido "${String(f.estatus)}"`);
      const fechaEstimada = fechaONull(f.fecha_obtencion_estimada);
      const notaHoja = String(f.nota ?? "").trim();
      const partes = [
        fechaEstimada ? `Obtención estimada: ${fechaEstimada}.` : null,
        notaHoja || null,
      ].filter(Boolean);
      return {
        fila,
        nombre: String(f.permiso).trim(),
        estatus,
        estatusCrudo: String(f.estatus),
        fechaObtencion: fechaONull(f.fecha_obtenido_real),
        fechaVencimiento: fechaONull(f.fecha_vencimiento),
        fechaEstimada,
        nota: partes.length > 0 ? partes.join(" ") : null,
      };
    });
}

async function main(): Promise<void> {
  const [ruta, proyectoSlug, bandera] = process.argv.slice(2);
  if (!ruta || !proyectoSlug) throw new Error("Uso: npm run licencias:sembrar -- <archivo.xlsx> <proyecto_slug> [--aplicar]");
  const aplicar = bandera === "--aplicar";
  const archivo = basename(ruta);

  const filas = leer(XLSX.read(readFileSync(ruta), { type: "buffer" }));
  if (filas.length === 0) throw new Error(`${HOJA} no trae ningún permiso.`);

  const op = await resolverOperacion("riberalta");
  const proyectoId = await proyectoPorSlug(op, proyectoSlug);
  const existentes = await seleccionarEn(op.alcance, licenciasInCanonico, eq(licenciasInCanonico.proyectoId, proyectoId));
  const porNombre = new Map(existentes.map((l) => [normalizar(l.nombre), l]));
  const repetidosHoja = filas.map((f) => normalizar(f.nombre)).filter((n, i, a) => a.indexOf(n) !== i);
  if (repetidosHoja.length > 0) throw new Error(`${HOJA}: permisos repetidos: ${[...new Set(repetidosHoja)].join(", ")}`);
  if (porNombre.size !== existentes.length) throw new Error("La base ya tiene licencias con el mismo nombre en este proyecto; resolver a mano antes.");

  const nuevas = filas.filter((f) => !porNombre.has(normalizar(f.nombre)));
  const cambios = filas.filter((f) => {
    const l = porNombre.get(normalizar(f.nombre));
    return l && (l.estatus !== f.estatus || l.fechaObtencion !== f.fechaObtencion || l.fechaVencimiento !== f.fechaVencimiento || (l.nota ?? null) !== f.nota);
  });

  console.log(`\n${archivo} · ${HOJA}: ${filas.length} permisos. En la base: ${existentes.length}. Nuevos: ${nuevas.length}. Con cambios: ${cambios.length}.\n`);
  for (const f of filas) {
    const marca = nuevas.includes(f) ? "+" : cambios.includes(f) ? "~" : " ";
    console.log(`  ${marca} ${f.estatus.padEnd(12)} obt ${f.fechaObtencion ?? "—"}  vence ${f.fechaVencimiento ?? "—"}  est ${f.fechaEstimada ?? "—"}  ${f.nombre}`);
  }
  if (!aplicar) {
    console.log("\nEn seco. Para escribir: --aplicar");
    return;
  }

  for (const f of nuevas) {
    await insertarEn(op.alcance, licenciasInCanonico, proyectoId, {
      nombre: f.nombre,
      dependencia: null,
      folio: null,
      estatus: f.estatus,
      fechaSolicitud: null,
      fechaObtencion: f.fechaObtencion,
      fechaVencimiento: f.fechaVencimiento,
      responsableId: null,
      recordatorioDias: RECORDATORIO_DIAS,
      costo: null,
      nota: f.nota,
    });
  }
  for (const f of cambios) {
    const l = porNombre.get(normalizar(f.nombre))!;
    // Por la puerta: la frontera de organización/proyecto va en el `where`.
    await actualizarEn(
      op.alcance,
      licenciasInCanonico,
      { estatus: f.estatus, fechaObtencion: f.fechaObtencion, fechaVencimiento: f.fechaVencimiento, nota: f.nota },
      eq(licenciasInCanonico.id, l.id),
    );
  }
  console.log(`\nInsertadas ${nuevas.length}, actualizadas ${cambios.length}. Listo.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
