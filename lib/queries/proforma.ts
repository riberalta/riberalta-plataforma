import { eq } from "drizzle-orm";

// Relativos y con extensión: mismo motivo que el resto de `lib/queries/` — ver
// el encabezado de `lectura.ts`.
import { agregarEn, seleccionarDe, seleccionarEn, type Alcance } from "../db/alcance.ts";
import {
  proformaParametricoInCanonico,
  vEgresosPorPartidaInLectura,
  vPylInLectura,
} from "../db/schema.ts";
import { numero, numeroONull } from "./convertir.ts";

/**
 * Las consultas del proforma paramétrico — task 023, B.1 y B.2.
 *
 * `proforma_parametrico` es una tabla, no una vista de `lectura`: entra por
 * `seleccionarEn()`, igual que `contratosObraInCanonico` en
 * `app/actions/obra.ts` — sin máscara de `puede_ver_costos()` en TypeScript,
 * el mismo trato que ya reciben las demás tablas de `canonico` leídas por esta
 * puerta. La política RLS de la migración 027 es defensa en profundidad
 * (regla 5 del proyecto: la conexión real bypassa RLS), no la frontera activa.
 */

/** Una fila de `canonico.proforma_parametrico` — la foto congelada. */
export type Proforma = {
  id: string;
  proyecto_id: string;
  documento_id: string | null;
  ingresos_totales: number;
  /** Negativo, como lo guardó A.2 — mismo signo que trae `Summary` del archivo. */
  comisiones_venta: number;
  costo_terreno: number;
  costo_directo_obra: number;
  costos_indirectos: number;
  costos_financieros: number;
  utilidad_neta: number;
  margen_pct: number;
  costo_obra_m2: number | null;
  precio_m2_promedio: number | null;
  /** Del archivo original, sin ajustar — ver `nota_metodologia`. */
  tir_proyecto: number | null;
  tir_objetivo: number | null;
  moic: number | null;
  development_budget: Record<string, number>;
  nota_metodologia: string | null;
  creado_en: string;
  creado_por: string | null;
};

/**
 * La foto del proyecto, o `null` si todavía no se ha sembrado una (la mayoría
 * de los proyectos hoy: A.2 solo corrió para San Jerónimo).
 *
 * `unique(proyecto_id)` en la 027 garantiza cuando mucho una fila.
 */
export async function proformaDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<Proforma | null> {
  const [fila] = await seleccionarEn(
    alcance,
    proformaParametricoInCanonico,
    eq(proformaParametricoInCanonico.proyectoId, proyectoId),
  );

  if (!fila) return null;

  return {
    id: fila.id,
    proyecto_id: fila.proyectoId,
    documento_id: fila.documentoId,
    ingresos_totales: numero(fila.ingresosTotales),
    comisiones_venta: numero(fila.comisionesVenta),
    costo_terreno: numero(fila.costoTerreno),
    costo_directo_obra: numero(fila.costoDirectoObra),
    costos_indirectos: numero(fila.costosIndirectos),
    costos_financieros: numero(fila.costosFinancieros),
    utilidad_neta: numero(fila.utilidadNeta),
    margen_pct: numero(fila.margenPct),
    costo_obra_m2: numeroONull(fila.costoObraM2),
    precio_m2_promedio: numeroONull(fila.precioM2Promedio),
    tir_proyecto: numeroONull(fila.tirProyecto),
    tir_objetivo: numeroONull(fila.tirObjetivo),
    moic: numeroONull(fila.moic),
    development_budget: fila.developmentBudget as Record<string, number>,
    nota_metodologia: fila.notaMetodologia,
    creado_en: fila.creadoEn,
    creado_por: fila.creadoPor,
  };
}

/**
 * Una cifra del proforma al lado de su equivalente vivo. `real` es `null`
 * cuando `puede_ver_costos()` la anula en `v_pyl` (regla ya establecida por
 * esa vista) o, en el caso de `egresos_totales`, cuando además el proyecto
 * simplemente no tiene gastos capturados todavía.
 */
export type CifraComparada = {
  proforma: number;
  real: number | null;
  /** `real` como % de `proforma`; `null` si no hay real o el proforma es 0. */
  avance_pct: number | null;
};

/** Qué tanto del proforma lleva lo real, en escala de porcentaje (13.5). */
function avancePct(proforma: number, real: number | null): number | null {
  if (real == null || proforma === 0) return null;
  return (real / proforma) * 100;
}

/** El resumen ejecutivo del proforma contra `v_pyl` — el nivel de `Summary`. */
export type ComparacionResumen = {
  ingresos_totales: CifraComparada;
  egresos_totales: CifraComparada;
  utilidad_neta: CifraComparada;
  margen_pct: CifraComparada;
};

/**
 * Un rubro del Development Budget contra lo ya erogado, agrupado por
 * `naturaleza` — no concepto por concepto.
 *
 * ---------------------------------------------------------------------------
 * Por qué por `naturaleza` y no por los once conceptos del jsonb
 * ---------------------------------------------------------------------------
 * Task 023 §1.1: los nombres de `development_budget` ("Costo Terreno Real",
 * "Total Costo Directo Construcción"…) no coinciden con `canonico.partidas`
 * ("Terreno", "Obra"…) y no hay tabla de equivalencias — inventar una hoy
 * sería adivinar un mapeo once-a-dieciséis sin que nadie lo haya pedido.
 * `naturaleza` sí es un vocabulario compartido: las cinco columnas de
 * `Summary` que ya vive en `proforma_parametrico`
 * (`costo_terreno`/`costo_directo_obra`/`costos_indirectos`/
 * `comisiones_venta`/`costos_financieros`) corresponden una a una con las
 * `naturaleza` de `canonico.partidas`. El desglose de once conceptos del
 * jsonb se muestra tal cual en la pantalla (C.1), informativo, sin un
 * "equivalente vivo" al lado.
 */
export type RubroComparado = {
  naturaleza: string;
  concepto: string;
  proforma: number;
  real: number | null;
  avance_pct: number | null;
};

/** El signo de las cinco columnas de costo en `proforma_parametrico` es negativo — A.2 conservó el de `Summary`. Aquí se compara contra un erogado que siempre es positivo. */
function comoMagnitud(valor: number): number {
  return Math.abs(valor);
}

const RUBROS_DEL_PROFORMA: ReadonlyArray<{
  naturaleza: "terreno" | "costo_duro" | "costo_blando" | "comercializacion" | "financiamiento";
  concepto: string;
  columna: (p: Proforma) => number;
}> = [
  { naturaleza: "terreno", concepto: "Costo de Terreno", columna: (p) => p.costo_terreno },
  { naturaleza: "costo_duro", concepto: "Costo Directo de Obra", columna: (p) => p.costo_directo_obra },
  { naturaleza: "costo_blando", concepto: "Costos Indirectos y Gastos", columna: (p) => p.costos_indirectos },
  { naturaleza: "comercializacion", concepto: "Comisiones de Venta", columna: (p) => p.comisiones_venta },
  { naturaleza: "financiamiento", concepto: "Costos Financieros", columna: (p) => p.costos_financieros },
];

/** La foto y su comparación contra lo vivo, o `null` si el proyecto no tiene foto sembrada. */
export type ComparacionProforma = {
  proforma: Proforma;
  resumen: ComparacionResumen;
  rubros: RubroComparado[];
};

/**
 * La foto del proyecto al lado de lo que `v_pyl`/`v_egresos_por_partida` ya
 * reportan — task 023 §B.2, "el valor no es la foto sola, es la foto al lado
 * de lo que ya existe".
 *
 * Sin vista nueva: el resumen sale de `v_pyl` con `seleccionarDe()`, y los
 * rubros de cuatro llamadas a `agregarEn()` sobre `v_egresos_por_partida`
 * filtradas por `naturaleza` — el mismo patrón que ya usa
 * `resumenDeContratos()` en `lib/queries/obra.ts`, para que la suma la haga
 * Postgres y no una banda de TypeScript (regla 2 del proyecto).
 */
export async function comparacionDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<ComparacionProforma | null> {
  const proforma = await proformaDelProyecto(alcance, proyectoId);
  if (!proforma) return null;

  const [pyl] = await seleccionarDe(
    alcance,
    vPylInLectura,
    eq(vPylInLectura.proyectoId, proyectoId),
  );

  // 🚨 Task 052 (12-oct-2026): "Real a la fecha" compara lo cobrado y lo
  // erogado a la fecha contra la foto. Antes tomaba `v_pyl.ingresos_totales`,
  // que es el VALOR TOTAL del proyecto (lista de todas las unidades), y le
  // restaba lo erogado a la fecha: Águilas salía con $165 M de "utilidad" y
  // 90% de margen. Utilidad y margen reales no existen a mitad del proyecto
  // (ingreso y gasto van a ritmos distintos), así que van en `null` y la
  // pantalla lo explica; la utilidad proyectada vive en el resumen
  // (`v_resumen_proyecto`, migración 041).
  const cobrado = numeroONull(pyl?.cobrado);
  const erogado = numeroONull(pyl?.egresosTotales);
  // La misma resta que ya usa `Summary!C18` (task 023 §1.3): ingresos menos
  // utilidad, no una suma nueva de las cinco columnas de costo.
  const egresosProforma = proforma.ingresos_totales - proforma.utilidad_neta;

  const resumen: ComparacionResumen = {
    ingresos_totales: {
      proforma: proforma.ingresos_totales,
      real: cobrado,
      avance_pct: avancePct(proforma.ingresos_totales, cobrado),
    },
    egresos_totales: {
      proforma: egresosProforma,
      real: erogado,
      avance_pct: avancePct(egresosProforma, erogado),
    },
    utilidad_neta: { proforma: proforma.utilidad_neta, real: null, avance_pct: null },
    // `proforma.margen_pct` es una fracción (0.2816); en pantalla, porcentaje.
    margen_pct: { proforma: proforma.margen_pct * 100, real: null, avance_pct: null },
  };

  const rubros: RubroComparado[] = [];
  for (const rubro of RUBROS_DEL_PROFORMA) {
    const agregado = await agregarEn(
      alcance,
      vEgresosPorPartidaInLectura,
      { erogado: vEgresosPorPartidaInLectura.erogado },
      eq(vEgresosPorPartidaInLectura.proyectoId, proyectoId),
      eq(vEgresosPorPartidaInLectura.naturaleza, rubro.naturaleza),
    );

    const proformaRubro = comoMagnitud(rubro.columna(proforma));
    const real = agregado.filas > 0 ? agregado.erogado : null;
    rubros.push({
      naturaleza: rubro.naturaleza,
      concepto: rubro.concepto,
      proforma: proformaRubro,
      real,
      avance_pct: avancePct(proformaRubro, real),
    });
  }

  return { proforma, resumen, rubros };
}
