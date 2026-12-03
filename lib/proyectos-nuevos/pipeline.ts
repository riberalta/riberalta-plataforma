/**
 * Estatus de pipeline de un proyecto — task 065 §3.1. Lógica pura.
 *
 * `activo` entra al portafolio como hasta hoy. Los otros tres viven en la
 * pestaña Pipeline y no suman a nada. Revivir un descartado es cambiarle el
 * estatus: su ficha y sus documentos se quedan.
 */

export const ESTATUS_PIPELINE = ["prospecto", "en_pausa", "descartado", "activo"] as const;
export type EstatusPipeline = (typeof ESTATUS_PIPELINE)[number];

export const ETIQUETA_ESTATUS: Readonly<Record<EstatusPipeline, string>> = {
  prospecto: "Prospecto",
  en_pausa: "En pausa",
  descartado: "Descartado",
  activo: "Activo",
};

export const DESCRIPCION_ESTATUS: Readonly<Record<EstatusPipeline, string>> = {
  prospecto: "En evaluación o underwriting",
  en_pausa: "Ni sí ni no por ahora",
  descartado: "Se dijo que no; se guarda el motivo",
  activo: "En marcha: entra al portafolio",
};

/** Con qué estatus puede nacer un proyecto. */
export const ESTATUS_DE_ALTA = ["prospecto", "activo"] as const satisfies readonly EstatusPipeline[];

export function esEstatusPipeline(valor: string): valor is EstatusPipeline {
  return (ESTATUS_PIPELINE as readonly string[]).includes(valor);
}

export function estaEnPipeline(estatus: EstatusPipeline): boolean {
  return estatus !== "activo";
}

const MAX_MOTIVO = 1000;

export type CambioValidado =
  | { ok: true; a: EstatusPipeline; motivo: string | null }
  | { ok: false; mensaje: string };

/** Mismo criterio que el `check` de la 049: descartar exige motivo. */
export function validarCambioDeEstatus(de: EstatusPipeline, a: string, motivoCrudo: string): CambioValidado {
  if (!esEstatusPipeline(a)) return { ok: false, mensaje: "Ese estatus no existe." };
  if (a === de) return { ok: false, mensaje: "El proyecto ya está en ese estatus." };
  const motivo = motivoCrudo.trim();
  if (motivo.length > MAX_MOTIVO) return { ok: false, mensaje: `El motivo es de máximo ${MAX_MOTIVO} caracteres.` };
  if (a === "descartado" && motivo === "") {
    return { ok: false, mensaje: "Escribe por qué se descarta: es lo que van a leer cuando el proyecto reviva." };
  }
  return { ok: true, a, motivo: motivo === "" ? null : motivo };
}

const TIPOS_PROYECTO = ["residencial", "oficinas", "hotel", "comercial", "industrial", "usos_mixtos"] as const;
export type TipoProyecto = (typeof TIPOS_PROYECTO)[number];
export const OPCIONES_TIPO_PROYECTO: readonly { valor: TipoProyecto; etiqueta: string }[] = [
  { valor: "residencial", etiqueta: "Residencial" },
  { valor: "usos_mixtos", etiqueta: "Usos mixtos" },
  { valor: "oficinas", etiqueta: "Oficinas" },
  { valor: "comercial", etiqueta: "Comercial" },
  { valor: "hotel", etiqueta: "Hotel" },
  { valor: "industrial", etiqueta: "Industrial" },
];

export function esTipoProyecto(valor: string): valor is TipoProyecto {
  return (TIPOS_PROYECTO as readonly string[]).includes(valor);
}

/**
 * Slug `[a-z0-9_]` a partir del nombre (mismo formato que exige
 * `proyecto:sembrar`). Si ya existe en la organización, quien llama le
 * agrega sufijo con `slugDisponible`.
 */
export function slugDeNombre(nombre: string): string {
  const base = nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60)
    .replace(/_+$/g, "");
  return base === "" ? "proyecto" : base;
}

export function slugDisponible(base: string, ocupados: ReadonlySet<string>): string {
  if (!ocupados.has(base)) return base;
  for (let i = 2; i < 1000; i += 1) {
    const candidato = `${base}_${i}`;
    if (!ocupados.has(candidato)) return candidato;
  }
  return `${base}_${Date.now()}`;
}

export const MAX_NOMBRE_PROYECTO = 120;
