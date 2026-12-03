/**
 * Lo que comparten los intérpretes de perfil — extraído de
 * `mapeo-modelo-financiero-ai.ts` cuando llegó el segundo formato
 * (`gastos_semanal_v1`, task 040). Lógica pura sobre un `Libro` ya leído:
 * no toca la base.
 */

import type { Celda, Hoja } from "./libro.ts";
import type { PerfilMapeo } from "./perfil.ts";

/** Una referencia a un catálogo que todavía no existe como fila — se resuelve al promover. */
export type ReferenciaCatalogo = {
  readonly tipo: "referencia_catalogo";
  readonly entidad: "tercero" | "cuenta" | "partida";
  readonly nombre: string;
  readonly marca?: Readonly<Record<string, boolean>>;
};

export type PropuestaGasto = {
  readonly concepto: string | null;
  readonly monto: string;
  readonly fecha: string;
  readonly formaPago: string | null;
  readonly folio: string;
  readonly partida: ReferenciaCatalogo;
  readonly beneficiario: ReferenciaCatalogo | null;
  readonly cuenta: ReferenciaCatalogo | null;
  /**
   * Solo `gastos_semanal_v1` (task 040) los puebla; el archivo general no
   * trae estos datos y los deja ausentes. Opcionales a propósito: una
   * propuesta vieja en staging sin ellos sigue siendo válida.
   */
  readonly subpartida?: ReferenciaCatalogo | null;
  readonly iva?: string | null;
  readonly fuentePago?: string | null;
  readonly conFactura?: boolean | null;
};

export type PropuestaPago = {
  readonly concepto: string;
  readonly monto: string;
  readonly fechaRecibido: string;
  readonly formaPago: string | null;
  readonly canal: string | null;
  readonly cliente: ReferenciaCatalogo | null;
  readonly nota: string | null;
  /** Número de unidad crudo — `unidad_venta_id` queda null en este perfil (task 021 §11). */
  readonly unidadCruda: string | null;
  /** `cuenta_default` del perfil (task 031) — la hoja no trae columna de cuenta por renglón. */
  readonly cuenta: ReferenciaCatalogo | null;
};

export type RenglonPropuesto<P> = {
  readonly hoja: string;
  readonly fila: number;
  readonly destino: "canonico.gastos" | "canonico.pagos_recibidos";
  readonly businessKey: string | null;
  readonly crudo: Readonly<Record<string, unknown>>;
  readonly propuesta: P | null;
  readonly motivoDuda: string | null;
  /** `true` cuando el renglón está completo y puede llegar preaprobado a la bandeja (task 010 Decisión 2). */
  readonly completo: boolean;
};

/** Construye `hoja[fila][columna]` por nombre, no por posición. */
export function mapaDeEncabezados(hoja: Hoja, filaEncabezado: number): ReadonlyMap<string, number> {
  const fila = hoja.filas[filaEncabezado] ?? [];
  const mapa = new Map<string, number>();
  fila.forEach((celda, indice) => {
    if (celda !== null && celda !== "") mapa.set(String(celda), indice);
  });
  return mapa;
}

export function valorDe(
  fila: readonly Celda[],
  mapa: ReadonlyMap<string, number>,
  columna: string,
): Celda {
  const indice = mapa.get(columna);
  if (indice === undefined) return null;
  return fila[indice] ?? null;
}

/** ¿Esta celda está genuinamente vacía? A diferencia de `norm()` en Python, no
 * trata el cero como centinela — aquí solo importa "no hay nada capturado". */
export function esVacia(celda: Celda): boolean {
  return celda === null || celda === "" || (typeof celda === "string" && celda.trim() === "");
}

export function textoDe(celda: Celda): string | null {
  if (esVacia(celda)) return null;
  return String(celda).trim();
}

export function enteroDe(celda: Celda): number | null {
  if (typeof celda === "number" && Number.isFinite(celda)) return Math.trunc(celda);
  if (typeof celda === "string" && celda.trim() !== "") {
    const n = Number(celda);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }
  return null;
}

/**
 * Fecha en texto ISO — como la guarda el Modelo Financiero AI. Hermana de
 * `fecha_texto_iso()` en `normalizacion.py`: acepta también un `Date` ya
 * parseado, por si un archivo real trae la celda con formato de fecha nativo.
 */
export function fechaTextoIso(celda: Celda): string | null {
  if (celda === null) return null;
  if (celda instanceof Date) {
    // UTC y no local: `cellDates` de SheetJS arma el `Date` a partir del
    // serial de Excel en UTC, y leer con métodos locales corre el riesgo de
    // desplazar un día según la zona horaria del proceso.
    return celda.toISOString().slice(0, 10);
  }
  const texto = String(celda).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function catalogo(
  definicion: PerfilMapeo,
  nombreCatalogo: string,
  valor: string | null,
): string | null {
  if (valor === null) return null;
  const tabla = definicion.catalogos?.[nombreCatalogo];
  if (!tabla) return null;
  return tabla[valor] ?? null;
}

/**
 * Réplica de `canonico.norm()` (`db/001_extensiones.sql`) para poder
 * consultar `naturaleza_por_partida` sin tocar la base — este módulo no lo
 * hace en absoluto (ver el encabezado del archivo). Minúsculas, sin acentos
 * (NFD + quitar marcas combinantes, equivalente a `unaccent` para español),
 * espacios colapsados. Las llaves de `naturaleza_por_partida` en el perfil
 * ya vienen en este formato — task 039 §3.1.
 */
export function normalizarNombreDePartida(nombre: string): string {
  return nombre
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ");
}

/**
 * ¿Esta partida es de las que exigen proveedor identificable? — task 039
 * §3.1/§3.4, decidido con Alex el 10-sep-2026: solo obra y costo blando
 * (honorarios, estudios, trámites). Notaría/marketing/financiamiento no lo
 * exigen — un renglón de "Gastos Notariales" legítimamente puede no tener
 * un tercero identificable.
 */
export function partidaExigeProveedor(definicion: PerfilMapeo, partidaNombre: string): boolean {
  const naturaleza = definicion.naturaleza_por_partida?.[normalizarNombreDePartida(partidaNombre)];
  return naturaleza === "costo_duro" || naturaleza === "costo_blando";
}
