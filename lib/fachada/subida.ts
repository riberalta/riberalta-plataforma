import { createHash } from "node:crypto";

import type { GeometriaFachada } from "./geometria.ts";

/**
 * Lo puro de `lib/subir-fachada.ts` — task 066, Fase 6: argumentos, guardas de
 * producción y armado de la fila. Sin base y sin red, para poder probarlo
 * (`lib/pruebas-fachada-subida.ts`).
 */

// ---------------------------------------------------------------------------
// Argumentos
// ---------------------------------------------------------------------------

export type ArgumentosSubida = {
  archivoJson: string;
  proyectoRef: string;
  simular: boolean;
  permitirCruce: boolean;
  carpetaMedios?: string;
  orgSlug: string;
  /** Hosts confirmados con `--confirmar-produccion=<host>`, en minúsculas. */
  confirmados: string[];
};

export const USO =
  "Uso: DATABASE_URL=… npm run fachada:subir -- <geometria.json> <proyecto-slug|id> [--simular] [--medios <carpeta>] [--permitir-cruce] [--org <slug>] [--confirmar-produccion=<host>]…";

/**
 * Banderas conocidas. Una bandera desconocida, una con `=` que no sea
 * `--confirmar-produccion=<host>` o un valor que falta es un error (el script
 * sale con 2): nada se ignora en silencio, porque `--simulr` escribiría de verdad.
 */
export function parsearArgumentos(args: readonly string[]): { ok: true; valor: ArgumentosSubida } | { ok: false; error: string } {
  const posicionales: string[] = [];
  const r: ArgumentosSubida = { archivoJson: "", proyectoRef: "", simular: false, permitirCruce: false, orgSlug: "riberalta", confirmados: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (!a.startsWith("--")) {
      posicionales.push(a);
      continue;
    }
    if (a.startsWith("--confirmar-produccion=")) {
      const host = a.slice("--confirmar-produccion=".length).trim().toLowerCase();
      if (!host) return { ok: false, error: "--confirmar-produccion=<host> necesita el host." };
      r.confirmados.push(host);
    } else if (a === "--confirmar-produccion") {
      return { ok: false, error: "--confirmar-produccion necesita el host: --confirmar-produccion=<host>." };
    } else if (a === "--simular") r.simular = true;
    else if (a === "--permitir-cruce") r.permitirCruce = true;
    else if (a === "--medios" || a === "--org") {
      const v = args[i + 1];
      if (!v || v.startsWith("--")) return { ok: false, error: `${a} necesita un valor.` };
      i++;
      if (a === "--medios") r.carpetaMedios = v;
      else r.orgSlug = v;
    } else if (a.includes("=")) {
      return { ok: false, error: `"${a}": la forma --bandera=valor no se acepta (usa "--bandera valor"; solo --confirmar-produccion lleva =).` };
    } else {
      return { ok: false, error: `Bandera desconocida: ${a}.` };
    }
  }
  if (posicionales.length !== 2) return { ok: false, error: "Faltan o sobran argumentos: se esperan <geometria.json> y <proyecto>." };
  r.archivoJson = posicionales[0]!;
  r.proyectoRef = posicionales[1]!;
  return { ok: true, valor: r };
}

// ---------------------------------------------------------------------------
// Guardas de producción
// ---------------------------------------------------------------------------

/** El host de una URL, en minúsculas y sin corchetes; `null` si no se puede leer. */
export function hostDe(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return null;
  }
}

/** localhost, 127.0.0.1, ::1 o `*.localhost`. */
export function esHostLocal(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".localhost");
}

export type ResultadoGuardas = { ok: true; avisos: string[] } | { ok: false; error: string };

/**
 * Decide si se puede seguir, ANTES de crear la conexión o el cliente de Storage.
 * Cada host remoto (la base y, si de verdad se va a subir a Storage, Supabase)
 * exige su propio `--confirmar-produccion=<host>`. Base local con Supabase remoto
 * (o al revés) es una inconsistencia y aborta.
 *
 * `subeMedios` es "se va a crear el cliente de Storage": `--medios` sin `--simular`.
 */
export function evaluarGuardas(entrada: {
  databaseUrl: string | undefined;
  supabaseUrl: string | undefined;
  subeMedios: boolean;
  confirmados: readonly string[];
}): ResultadoGuardas {
  if (!entrada.databaseUrl) return { ok: false, error: "Falta DATABASE_URL explícita. Este script no lee .env.local." };
  const hostBase = hostDe(entrada.databaseUrl);
  if (!hostBase) return { ok: false, error: "DATABASE_URL no se puede leer como URL." };
  const confirmados = new Set(entrada.confirmados.map((h) => h.toLowerCase()));
  const avisos: string[] = [];
  const remotos: { que: string; host: string }[] = [];
  if (!esHostLocal(hostBase)) remotos.push({ que: "la base (DATABASE_URL)", host: hostBase });

  if (entrada.subeMedios) {
    if (!entrada.supabaseUrl) return { ok: false, error: "Con --medios hace falta NEXT_PUBLIC_SUPABASE_URL explícita." };
    const hostSupabase = hostDe(entrada.supabaseUrl);
    if (!hostSupabase) return { ok: false, error: "NEXT_PUBLIC_SUPABASE_URL no se puede leer como URL." };
    const baseLocal = esHostLocal(hostBase);
    const supabaseLocal = esHostLocal(hostSupabase);
    if (baseLocal !== supabaseLocal) {
      return {
        ok: false,
        error: `Inconsistencia: DATABASE_URL (${hostBase}) y NEXT_PUBLIC_SUPABASE_URL (${hostSupabase}) no son del mismo tipo (una local y otra remota). Se aborta antes de tocar nada.`,
      };
    }
    if (!supabaseLocal && hostSupabase !== hostBase) remotos.push({ que: "Storage (NEXT_PUBLIC_SUPABASE_URL)", host: hostSupabase });
  }

  for (const { que, host } of remotos) {
    if (!confirmados.has(host)) {
      return {
        ok: false,
        error: `${que} apunta a ${host}, que no es local. Para seguir hace falta --confirmar-produccion=${host} (y aprobación y respaldo previos).`,
      };
    }
    avisos.push(`Base NO local: ${que} → ${host}. Se escribirá en una base real, no en la desechable.`);
  }
  return { ok: true, avisos };
}

// ---------------------------------------------------------------------------
// Armado de la fila
// ---------------------------------------------------------------------------

export type FuenteRef = {
  archivo: string;
  sha256: string;
  fecha: string;
  subido_por_script: "subir-fachada";
  medios: string[];
};

function mediosPrevios(previo: unknown): string[] {
  if (typeof previo !== "object" || previo === null) return [];
  const m = (previo as { medios?: unknown }).medios;
  return Array.isArray(m) ? m.filter((x): x is string => typeof x === "string") : [];
}

/**
 * La fila de `canonico.fachadas` que escribe el script. Pura: la fecha y el
 * `fuente_ref` previo entran como parámetros, así que dos armados iguales dan el
 * mismo resultado (y el mismo sha256, que sale de los bytes del archivo).
 *
 * `mediosSubidos` es `null` cuando la corrida no subió medios (sin `--medios`):
 * entonces se conserva el `medios` del `fuente_ref` previo en vez de borrarlo.
 */
export function armarFila(entrada: {
  geometria: GeometriaFachada;
  bytesDelArchivo: Uint8Array;
  nombreArchivo: string;
  mediosSubidos: readonly string[] | null;
  fuenteRefPrevio: unknown;
  fecha: string;
}): { geometria: GeometriaFachada; version: number; fuenteRef: FuenteRef } {
  return {
    geometria: entrada.geometria,
    version: entrada.geometria.version,
    fuenteRef: {
      archivo: entrada.nombreArchivo,
      sha256: createHash("sha256").update(entrada.bytesDelArchivo).digest("hex"),
      fecha: entrada.fecha,
      subido_por_script: "subir-fachada",
      medios: entrada.mediosSubidos === null ? mediosPrevios(entrada.fuenteRefPrevio) : [...entrada.mediosSubidos],
    },
  };
}
