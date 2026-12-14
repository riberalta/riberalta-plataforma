/**
 * Capas de la fachada: cómo se pinta cada unidad — task 066, Fase 5.
 *
 * Una capa decide la CLASE VISUAL de una unidad (un nombre, no un color) y el
 * texto corto que lleva encima. El color, el patrón y el trazo de cada clase
 * viven en la UI (`components/proyectos/fachada/capas.ts`); aquí no hay estilos
 * y por eso las pruebas corren sin navegador.
 *
 * 🚨 Nada se calcula aquí. `pct_cobrado` llega de `lectura.v_fachada_unidades`
 * (regla 2): la capa solo lo clasifica y lo acota entre 0 y 1 para dibujar el
 * relleno. El `texto` de una cifra lo da la pantalla con `lib/formato.ts`.
 *
 * Archivo puro (corre con `node --experimental-strip-types`): sin enums.
 */

export type IdCapa = "estatus" | "cobranza";

export type ClaseVisual =
  | "vendida"
  | "apartada"
  | "disponible"
  | "aportada"
  | "cobro"
  | "permuta"
  | "sincontrato";

/** Lo mínimo que una capa necesita de una unidad de `v_fachada_unidades`. */
export type UnidadPintable = {
  clave: string | null;
  etiqueta: string | null;
  estatus: string | null;
  /** `v_fachada_unidades.pct_cobrado`: numeric (llega como texto) o null sin precio. */
  pctCobrado: string | number | null;
  /**
   * `v_fachada_unidades.por_cobrar` (opcional). Solo sirve para distinguir una
   * aportada CON plan (por cobrar > 0) de una permuta pura (la vista le da 0).
   */
  porCobrar?: string | number | null;
};

export type EstiloUnidad = {
  clase: ClaseVisual;
  /** Palabra corta para la celda y para el `aria-label` ("vendida", "permuta", "sin contrato"). */
  palabra: string;
  /** Solo la capa de cobranza con precio: el % tal cual lo dio la vista (sin redondear). */
  pct: number | null;
  /** Fracción 0–1 del relleno proporcional (el `pct` acotado). null si no aplica. */
  avance: number | null;
};

export type EntradaLeyenda = { clase: ClaseVisual; texto: string; detalle?: string };

export type Capa = {
  id: IdCapa;
  nombre: string;
  leyenda: readonly EntradaLeyenda[];
};

/** Un numeric de la vista (texto) → número finito, o null. Vacío o basura = null, no cero. */
export function aNumero(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Las cubetas del estatus son las mismas de `lib/etiquetas.ts`: vendida,
 * escriturada y finiquitada comparten clase (`v_inventario` las agrupa); cancelada
 * y cualquier estatus desconocido se ven como disponible (un renglón sin venta).
 */
const CLASE_DE_ESTATUS: Record<string, ClaseVisual> = {
  vendida: "vendida",
  escriturada: "vendida",
  finiquitada: "vendida",
  apartada: "apartada",
  aportada: "aportada",
  disponible: "disponible",
  cancelada: "disponible",
};

export function claseDeEstatus(estatus: string | null): ClaseVisual {
  return (estatus !== null && CLASE_DE_ESTATUS[estatus]) || "disponible";
}

/** La palabra del estatus tal como la dice `lib/etiquetas.ts` (se repite aquí para no importar el alias `@/`). */
const PALABRA_DE_ESTATUS: Record<string, string> = {
  disponible: "disponible",
  apartada: "apartada",
  vendida: "vendida",
  escriturada: "escriturada",
  finiquitada: "finiquitada",
  cancelada: "cancelada",
  aportada: "aportada",
};

export const CAPAS: readonly Capa[] = [
  {
    id: "estatus",
    nombre: "Estatus",
    leyenda: [
      { clase: "vendida", texto: "Vendida", detalle: "incluye escriturada y finiquitada" },
      { clase: "apartada", texto: "Apartada" },
      { clase: "aportada", texto: "Aportada (permuta)" },
      { clase: "disponible", texto: "Disponible" },
    ],
  },
  {
    id: "cobranza",
    nombre: "Cobranza",
    leyenda: [
      { clase: "cobro", texto: "% cobrado sobre el precio", detalle: "el relleno es proporcional" },
      { clase: "permuta", texto: "Aportada, se liquida en especie" },
      { clase: "sincontrato", texto: "Sin precio de lista" },
    ],
  },
];

export function capaPorId(id: string): Capa {
  return CAPAS.find((c) => c.id === id) ?? CAPAS[0]!;
}

/** El estilo de una unidad en una capa. */
export function estiloDeUnidad(capa: IdCapa, u: UnidadPintable): EstiloUnidad {
  if (capa === "cobranza") {
    const pct = aNumero(u.pctCobrado);
    // Una aportada (permuta) sin nada por cobrar ni cobrado no tiene avance que mostrar: es "permuta".
    // Con plan (por cobrar > 0) o con algo cobrado, muestra su avance como cualquier unidad.
    const permutaPura = u.estatus === "aportada" && !((aNumero(u.porCobrar) ?? 0) > 0) && !((pct ?? 0) > 0);
    if (pct !== null && !permutaPura) {
      // El relleno se acota: un sobrepago (pct > 100) llena la celda, no la desborda.
      const avance = Math.min(1, Math.max(0, pct / 100));
      return { clase: "cobro", palabra: "cobrado", pct, avance };
    }
    if (u.estatus === "aportada") return { clase: "permuta", palabra: "permuta", pct: null, avance: null };
    return { clase: "sincontrato", palabra: "sin precio", pct: null, avance: null };
  }
  const palabra = (u.estatus !== null && PALABRA_DE_ESTATUS[u.estatus]) || u.estatus || "sin estatus";
  return { clase: claseDeEstatus(u.estatus), palabra, pct: null, avance: null };
}

/**
 * El texto del lector de pantalla de una unidad: clave, estatus y, en la capa
 * de cobranza, el % (con `formatoPct` que pone la pantalla). No depende del color.
 */
export function ariaDeUnidad(
  capa: IdCapa,
  u: UnidadPintable,
  formatoPct: (pct: number) => string,
): string {
  const nombre = u.clave ?? u.etiqueta ?? "sin clave";
  const estatus = (u.estatus !== null && PALABRA_DE_ESTATUS[u.estatus]) || u.estatus || "sin estatus";
  if (capa === "cobranza") {
    const e = estiloDeUnidad("cobranza", u);
    const cobro = e.pct !== null ? `${formatoPct(e.pct)} cobrado` : e.palabra;
    return `Unidad ${nombre}, ${estatus}, ${cobro}`;
  }
  return `Unidad ${nombre}, ${estatus}`;
}
