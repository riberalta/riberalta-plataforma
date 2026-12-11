import type { CanalVenta, EstatusVenta, UnidadDeVenta } from "@/lib/queries/lectura";
// Relativo y con extensión, no `@/lib/texto`, y no es capricho: este módulo lo
// carga `lib/pruebas-inventario.ts` con `node --experimental-strip-types`, que
// no conoce el alias `@/`. Los imports de tipo sí pueden usarlo porque se
// borran al compilar; **los de valor no**. `allowImportingTsExtensions` está
// activo en `tsconfig.json`, así que tsc y Node lo resuelven igual.
import { quitarAcentos } from "./texto.ts";

/**
 * Filtro, búsqueda y orden de la página de inventario.
 *
 * Vive aparte de los componentes y de `lib/queries/` a propósito, igual que
 * `lib/permisos.ts`: es lógica pura, sin conexión ni `next/headers`, así que se
 * puede razonar sola y la usan tanto la página como el route handler que
 * exporta el CSV. **Que las dos llamen exactamente a estas funciones es lo que
 * hace cierta la promesa de que el archivo descargado trae lo que la pantalla
 * mostró**; una segunda implementación del mismo filtro en el route handler
 * sería la forma más natural de romperla sin que nadie lo note.
 *
 * Nada de esto es seguridad. Filtrar treinta renglones que RLS ya devolvió es
 * presentación: lo que acota qué filas existen es el alcance por proyecto en la
 * base, y eso ya ocurrió antes de que estas funciones vean un arreglo.
 *
 * Y nada de esto calcula. Ordenar, filtrar y buscar sobre filas ya computadas
 * es exactamente el cómputo que la regla 1 admite; ninguna función de aquí
 * suma, divide ni promedia.
 */

const ESTATUS: readonly EstatusVenta[] = [
  "disponible",
  "apartada",
  "vendida",
  "escriturada",
  "finiquitada",
  "cancelada",
  "aportada",
];

const CANALES: readonly CanalVenta[] = ["propia", "broker"];

/** Valor del filtro de canal para las unidades que no traen ninguno. */
export const SIN_CANAL = "sin-canal";

/** Las nueve columnas de la tabla, que son las nueve por las que se ordena. */
export const COLUMNAS_ORDENABLES = [
  "etiqueta",
  "estatus",
  "canal",
  "cliente",
  "m2_total",
  "precio_lista",
  "precio_m2",
  "cobrado",
  "por_cobrar",
] as const;

export type ColumnaOrden = (typeof COLUMNAS_ORDENABLES)[number];
export type Direccion = "asc" | "desc";

export type FiltrosInventario = {
  estatus: EstatusVenta | null;
  canal: CanalVenta | typeof SIN_CANAL | null;
  busqueda: string;
  orden: ColumnaOrden;
  direccion: Direccion;
};

export const FILTROS_INICIALES: FiltrosInventario = {
  estatus: null,
  canal: null,
  busqueda: "",
  orden: "etiqueta",
  direccion: "asc",
};

/** Lo que llega en la URL: una cadena, varias, o nada. */
export type ParametrosBusqueda = Record<string, string | string[] | undefined>;

function primero(valor: string | string[] | undefined): string | null {
  if (valor == null) return null;
  return Array.isArray(valor) ? (valor[0] ?? null) : valor;
}

/**
 * Un `URLSearchParams` con **la misma forma** que Next le entrega a una página.
 *
 * 🚨 Existe por un bug real. El route handler del CSV usaba
 * `Object.fromEntries(searchParams)`, que ante una clave repetida se queda con
 * la última; Next entrega esas mismas claves como arreglo y `primero()` toma la
 * primera. Con `?estatus=vendida&estatus=disponible`, la pantalla filtraba por
 * `vendida` y el archivo bajaba `disponible`.
 *
 * Que las dos rutas llamen a la misma función de filtrado no sirve de nada si
 * le entregan entradas distintas, así que la traducción también vive aquí.
 */
export function parametrosDe(busqueda: URLSearchParams): ParametrosBusqueda {
  const parametros: ParametrosBusqueda = {};

  for (const clave of new Set(busqueda.keys())) {
    const valores = busqueda.getAll(clave);
    parametros[clave] = valores.length > 1 ? valores : valores[0];
  }

  return parametros;
}

/**
 * Interpreta el query string.
 *
 * Todo valor que no reconozca lo descarta en silencio y cae al default. Es
 * deliberado: la URL la teclea cualquiera y la comparte cualquiera, y un
 * `?estatus=<script>` tiene que producir la tabla completa, no una pantalla de
 * error ni un filtro que se cuela hasta una consulta.
 */
export function leerFiltros(parametros: ParametrosBusqueda): FiltrosInventario {
  const estatus = primero(parametros.estatus);
  const canal = primero(parametros.canal);
  const busqueda = primero(parametros.q);
  const orden = primero(parametros.orden);
  const direccion = primero(parametros.dir);

  return {
    estatus: ESTATUS.includes(estatus as EstatusVenta)
      ? (estatus as EstatusVenta)
      : null,
    canal:
      canal === SIN_CANAL || CANALES.includes(canal as CanalVenta)
        ? (canal as CanalVenta | typeof SIN_CANAL)
        : null,
    busqueda: (busqueda ?? "").trim(),
    orden: COLUMNAS_ORDENABLES.includes(orden as ColumnaOrden)
      ? (orden as ColumnaOrden)
      : FILTROS_INICIALES.orden,
    direccion: direccion === "desc" ? "desc" : "asc",
  };
}

/** El query string de unos filtros. Lo que está en su default no se escribe. */
export function escribirFiltros(filtros: FiltrosInventario): string {
  const parametros = new URLSearchParams();

  if (filtros.estatus) parametros.set("estatus", filtros.estatus);
  if (filtros.canal) parametros.set("canal", filtros.canal);
  if (filtros.busqueda) parametros.set("q", filtros.busqueda);
  if (filtros.orden !== FILTROS_INICIALES.orden) {
    parametros.set("orden", filtros.orden);
  }
  if (filtros.direccion !== FILTROS_INICIALES.direccion) {
    parametros.set("dir", filtros.direccion);
  }

  return parametros.toString();
}

/** ¿Hay algo que limpiar? El orden no cuenta: no esconde renglones. */
export function hayFiltrosActivos(filtros: FiltrosInventario): boolean {
  return Boolean(filtros.estatus || filtros.canal || filtros.busqueda);
}

/**
 * Búsqueda por etiqueta o por cliente, sin acentos y sin importar mayúsculas.
 *
 * El borrado de acentos vive en `lib/texto.ts` porque el route handler del CSV
 * necesita la misma regla para el nombre del archivo.
 */
function normalizar(texto: string): string {
  return quitarAcentos(texto).toLowerCase();
}

function coincide(unidad: UnidadDeVenta, busqueda: string): boolean {
  if (!busqueda) return true;

  const aguja = normalizar(busqueda);
  const etiqueta = normalizar(unidad.etiqueta);
  const cliente = unidad.cliente ? normalizar(unidad.cliente) : "";

  return etiqueta.includes(aguja) || cliente.includes(aguja);
}

/**
 * Compara dos valores **que existen**. Los nulos no llegan aquí.
 *
 * La nulidad se resuelve en `aplicarFiltros`, antes de aplicar la dirección, y
 * la separación es el arreglo de un bug real: esta función devolvía ±1 para
 * empujar los nulos al final, pero quien la llamaba multiplicaba **ese mismo
 * resultado** por el signo de la dirección, así que al invertir la columna los
 * nulos saltaban al frente. Ordenar "Por cobrar" de mayor a menor encabezaba la
 * tabla con las unidades que no tienen dato.
 *
 * Un null es "no hay dato", y no hay dato no es ni el más grande ni el más
 * pequeño: no puede viajar con el orden.
 */
function comparar(a: string | number, b: string | number): number {
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }

  return String(a).localeCompare(String(b), "es", { numeric: true });
}

function valorDe(
  unidad: UnidadDeVenta,
  columna: ColumnaOrden,
): string | number | null {
  switch (columna) {
    case "etiqueta":
      return unidad.etiqueta;
    case "estatus":
      return unidad.estatus;
    case "canal":
      return unidad.canal;
    case "cliente":
      return unidad.cliente;
    case "m2_total":
      return unidad.m2_total;
    case "precio_lista":
      return unidad.precio_lista;
    case "precio_m2":
      return unidad.precio_m2;
    case "cobrado":
      return unidad.cobrado;
    case "por_cobrar":
      return unidad.por_cobrar;
  }
}

/**
 * Aplica filtros, búsqueda y orden. Devuelve un arreglo nuevo.
 *
 * `toSorted` y no `sort`: el arreglo que llega es el que devolvió la consulta y
 * ordenarlo en su lugar lo mutaría para todo lo que lo tenga referenciado —la
 * banda de totales, en este caso—. Node 20 y todos los navegadores que este
 * producto soporta lo traen.
 */
export function aplicarFiltros(
  unidades: readonly UnidadDeVenta[],
  filtros: FiltrosInventario,
): UnidadDeVenta[] {
  const filtradas = unidades.filter((unidad) => {
    if (filtros.estatus && unidad.estatus !== filtros.estatus) return false;

    if (filtros.canal === SIN_CANAL && unidad.canal != null) return false;
    if (
      filtros.canal &&
      filtros.canal !== SIN_CANAL &&
      unidad.canal !== filtros.canal
    ) {
      return false;
    }

    return coincide(unidad, filtros.busqueda);
  });

  const signo = filtros.direccion === "desc" ? -1 : 1;

  return filtradas.toSorted((a, b) => {
    const va = valorDe(a, filtros.orden);
    const vb = valorDe(b, filtros.orden);

    // Los nulos se resuelven **antes** de aplicar la dirección y su resultado
    // no se multiplica por el signo: van al final tanto de mayor a menor como
    // al revés. Ver la nota de `comparar`.
    if (va == null && vb != null) return 1;
    if (vb == null && va != null) return -1;

    if (va != null && vb != null) {
      const resultado = comparar(va, vb) * signo;
      if (resultado !== 0) return resultado;
    }

    // Desempate estable por etiqueta: sin él, ordenar por una columna con
    // valores repetidos —estatus, canal— deja las filas en un orden que cambia
    // entre renders, y la tabla "parpadea" al navegar. También ordena entre sí
    // a las filas que no tienen dato en la columna elegida.
    return a.etiqueta.localeCompare(b.etiqueta, "es", { numeric: true });
  });
}

/**
 * ¿La escrituración de esta unidad ya está cerrada? Task 044, a pedido de
 * Alex: si la unidad está escriturada —por estatus (`escriturada`,
 * `finiquitada`) o porque ya tiene fecha—, la fecha de escrituración no se
 * captura ni se cambia desde la ficha. La usan el formulario y la acción.
 */
export function escrituraBloqueada(estatus: string, fechaEscritura: string | null): boolean {
  return fechaEscritura !== null || estatus === "escriturada" || estatus === "finiquitada";
}
