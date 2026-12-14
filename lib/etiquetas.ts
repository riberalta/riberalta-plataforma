import type { VarianteBadge } from "@/components/ui/badge";
import type {
  CanalVenta,
  EstatusVenta,
  NaturalezaPartida,
} from "@/lib/queries/lectura";

/**
 * Traduce los enums de `canonico.proyectos` a lo que se lee en pantalla.
 *
 * `wireframe.md:666` dice que el tipo sale de `tipo_proyecto`; la columna real
 * es `tipo` y `canonico.tipo_proyecto` es el enum. Sus valores van en
 * minúsculas y sin acento, así que este mapa es presentación, no dato de
 * negocio: si el enum gana un valor y este mapa no se actualiza, se ve el
 * valor crudo en vez de romperse la pantalla.
 */

const ETIQUETAS_TIPO: Record<string, string> = {
  residencial: "Residencial",
  oficinas: "Oficinas",
  hotel: "Hotel",
  comercial: "Comercial",
  industrial: "Industrial",
  usos_mixtos: "Usos mixtos",
};

const ETIQUETAS_FASE: Record<string, string> = {
  preinversion: "Preinversión",
  desarrollo: "En desarrollo",
  comercializacion: "En comercialización",
  estabilizado: "Estabilizado",
  cerrado: "Cerrado",
};

export function etiquetaTipo(tipo: string): string {
  return ETIQUETAS_TIPO[tipo] ?? tipo;
}

export function etiquetaFase(fase: string): string {
  return ETIQUETAS_FASE[fase] ?? fase;
}

/* ---------------------------------------------------------------------------
 * Inventario
 * ------------------------------------------------------------------------ */

const ETIQUETAS_ESTATUS: Record<EstatusVenta, string> = {
  disponible: "disponible",
  apartada: "apartada",
  vendida: "vendida",
  escriturada: "escriturada",
  finiquitada: "finiquitada",
  cancelada: "cancelada",
  aportada: "aportada (permuta)",
};

/**
 * Los seis estatus del enum, en tres cubetas de color.
 *
 * `ui_theme.md:133-134` definía tres estados y los datos son otros: los dos más
 * frecuentes —escriturada 12 y vendida 11— no tenían color, y `cancelada`
 * existe en el enum aunque hoy no haya ninguna. **Ese documento se corrige
 * desde aquí.**
 *
 * `vendida`, `escriturada` y `finiquitada` comparten `success` por consistencia
 * interna, no por comodidad: `v_inventario` ya agrupa a los tres en `vendidas`
 * (`009:67`), así que pintarlos distinto contradiría la banda de totales de la
 * misma pantalla. La palabra carga la distinción, que es lo que manda
 * `ui_theme.md:46`.
 *
 * `disponible` y `cancelada` van en neutro, y no en `destructive`: una unidad
 * cancelada es un renglón sin venta, no una alerta.
 */
const VARIANTES_ESTATUS: Record<EstatusVenta, VarianteBadge> = {
  vendida: "vendida",
  escriturada: "vendida",
  finiquitada: "vendida",
  apartada: "apartada",
  disponible: "disponible",
  cancelada: "disponible",
  aportada: "aportada",
};

export function etiquetaEstatus(estatus: string): string {
  return ETIQUETAS_ESTATUS[estatus as EstatusVenta] ?? estatus;
}

export function varianteEstatus(estatus: string): VarianteBadge {
  return VARIANTES_ESTATUS[estatus as EstatusVenta] ?? "disponible";
}

/**
 * Los dos valores de `canonico.canal_venta`.
 *
 * **El wireframe escribe "Directo", que no existe en la base.** Se muestran las
 * etiquetas del enum: inventar "Directo" haría que el CSV que el cliente
 * descargue no coincidiera con lo que hay guardado, y esa es justo la clase de
 * discrepancia que este producto existe para no tener.
 */
const ETIQUETAS_CANAL: Record<CanalVenta, string> = {
  propia: "Propia",
  broker: "Broker",
};

/** `pagos_recibidos.forma_pago`. `especie` y `permuta` (050) no son caja. */
const FORMAS_DE_PAGO: Record<string, string> = {
  efectivo: "efectivo",
  transferencia: "transferencia",
  cheque: "cheque",
  tarjeta: "tarjeta",
  otro: "otro medio",
  especie: "en especie (no es caja)",
  permuta: "permuta (no es caja)",
};

export function etiquetaFormaPago(forma: string | null): string | null {
  if (forma === null) return null;
  return FORMAS_DE_PAGO[forma] ?? forma;
}

export function etiquetaCanal(canal: string | null): string | null {
  if (canal == null) return null;
  return ETIQUETAS_CANAL[canal as CanalVenta] ?? canal;
}

/* ---------------------------------------------------------------------------
 * Egresos
 * ------------------------------------------------------------------------ */

/**
 * Las siete naturalezas del enum, a etiqueta legible.
 *
 * **Esto sí se puede mapear; los nombres de partida no.** El enum
 * `canonico.naturaleza_partida` es del producto: lo definió la 003 y es igual
 * para todos los clientes. El catálogo de partidas, en cambio, lo construye el
 * ETL desde el Excel de cada cliente, así que un `if partida === 'Obra'`
 * revienta con el cliente dos. La distinción es la que sostiene la tesis
 * multi-tenant.
 */
const ETIQUETAS_NATURALEZA: Record<NaturalezaPartida, string> = {
  terreno: "Terreno",
  costo_duro: "Costo duro",
  costo_blando: "Costo blando",
  comercializacion: "Comercialización",
  financiamiento: "Financiamiento",
  operacion: "Operación",
  otro: "Otro",
};

/**
 * Naturaleza a serie de color.
 *
 * `ui_theme.md` fijaba siete series contra partidas **con nombre** —Terreno,
 * Obra, Licencias y permisos…— y ninguno de esos nombres existe en la base: las
 * partidas reales son once y salen del Excel del cliente. Reasignar por partida
 * habría roto el "no reasignar" en cuanto llegara el segundo cliente con su
 * propio catálogo.
 *
 * Se colorea por naturaleza porque el enum tiene **exactamente siete valores**,
 * los mismos siete que series hay, y pertenece al producto. Seis conservan la
 * intención original; la única que se mueve es `--chart-4`, de "Honorarios
 * legales" a `operacion`, que hoy no tiene datos.
 *
 * Consecuencia visible: las seis partidas `costo_blando` comparten color. **En
 * una tabla está bien** —la barra mide magnitud, el nombre ya está en el
 * renglón y el color agrupa por tipo de costo—. En una dona sería inservible, y
 * por eso esta página no lleva dona.
 */
const SERIES_NATURALEZA: Record<NaturalezaPartida, string> = {
  terreno: "var(--color-chart-1)",
  costo_duro: "var(--color-chart-2)",
  costo_blando: "var(--color-chart-3)",
  operacion: "var(--color-chart-4)",
  comercializacion: "var(--color-chart-5)",
  financiamiento: "var(--color-chart-6)",
  otro: "var(--color-chart-7)",
};

export function etiquetaNaturaleza(naturaleza: string): string {
  return ETIQUETAS_NATURALEZA[naturaleza as NaturalezaPartida] ?? naturaleza;
}

export function serieDeNaturaleza(naturaleza: string): string {
  return SERIES_NATURALEZA[naturaleza as NaturalezaPartida] ?? "var(--color-chart-7)";
}
