import { numero, paraNombreDeArchivo, texto } from "./csv.ts";
import { esUuid } from "./ids.ts";
import type { ParametrosBusqueda } from "./inventario.ts";
import type { MovimientoTrazable } from "./queries/lectura.ts";

/**
 * Filtros y paginación de la página de trazabilidad — task 008.
 *
 * Lógica pura, sin conexión ni `next/headers`, igual que `lib/inventario.ts` y
 * `lib/egresos.ts`. **La comparten la pantalla y el route handler que exporta el
 * CSV**, y eso no es comodidad: es lo que hace cierta la promesa de que el
 * archivo descargado trae lo que la pantalla mostró. Este proyecto ya rompió esa
 * promesa dos veces —el CSV del inventario en el 005, el de egresos en el 007—
 * escribiendo el mismo filtro dos veces.
 *
 * ---------------------------------------------------------------------------
 * 🚨 AQUÍ SÍ SE VALIDA, Y NO ES PRESENTACIÓN
 * ---------------------------------------------------------------------------
 * A diferencia de `lib/inventario.ts`, estos filtros **no se aplican en
 * TypeScript sobre filas ya traídas: viajan a la base**. Con 455 movimientos y
 * paginación de servidor no hay arreglo que filtrar — hay un `where`.
 *
 * Eso cambia lo que significa un valor basura. Un `?partida=abc` no produce
 * "cero resultados": produce `22P02 invalid input syntax for type uuid`, y un
 * `?desde=ayer` produce `22007 invalid input syntax for type date`. Los dos
 * revientan la página con el `error.tsx`, que dice que falló la consulta — el
 * mismo defecto que el code review encontró en la ruta de descarga del
 * expediente y en `guardarFechasDeUnidad`.
 *
 * Por eso lo que no tiene forma válida **se descarta y se trata como si no
 * viniera**. Un filtro que no se entiende no acota: sería peor esconder
 * renglones por un parámetro mal escrito que ignorarlo.
 *
 * Y nada de esto calcula. No hay una suma ni un promedio en este archivo: el
 * total del encabezado lo produce SQL por `agregarEn()`.
 */

/**
 * Cincuenta por página.
 *
 * La regla de tablas del tema pide 20 renglones visibles sin scroll en una
 * laptop; 50 la respeta —los primeros 20 caen sobre la línea de flotación— y
 * deja los 455 movimientos en 10 páginas en vez de 23. La contadora audita, no
 * navega: quiere poder decir "renglón 312" por teléfono.
 */
export const POR_PAGINA = 50;

export type FiltrosTrazabilidad = {
  /** Id de partida. Null si no vino o si no era un uuid. */
  partidaId: string | null;
  /** Fecha ISO `YYYY-MM-DD`, inclusiva. */
  desde: string | null;
  /** Fecha ISO `YYYY-MM-DD`, inclusiva. */
  hasta: string | null;
  /** Texto libre, ya recortado. Cadena vacía si no hay. */
  busqueda: string;
};

export const FILTROS_INICIALES: FiltrosTrazabilidad = {
  partidaId: null,
  desde: null,
  hasta: null,
  busqueda: "",
};

function primero(valor: string | string[] | undefined): string | null {
  if (Array.isArray(valor)) return valor[0] ?? null;
  return valor ?? null;
}

/**
 * `YYYY-MM-DD` y que además exista en el calendario.
 *
 * La forma no basta: `2026-02-31` la cumple y Postgres la rechaza con `22008
 * date/time field value out of range`. Se comprueba construyendo la fecha y
 * viendo si sobrevive el viaje de ida y vuelta — el mismo criterio que
 * `comoFecha()` de `app/actions/unidades.ts`, que existe por la misma razón.
 */
export function esFechaIso(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;

  const fecha = new Date(`${valor}T00:00:00Z`);
  if (Number.isNaN(fecha.getTime())) return false;

  return fecha.toISOString().slice(0, 10) === valor;
}

/** Los filtros que trae la URL, ya saneados. */
export function leerFiltros(
  parametros: ParametrosBusqueda,
): FiltrosTrazabilidad {
  const partida = primero(parametros.partida);
  const desde = primero(parametros.desde);
  const hasta = primero(parametros.hasta);
  const busqueda = primero(parametros.q);

  let desdeValido = desde && esFechaIso(desde) ? desde : null;
  let hastaValido = hasta && esFechaIso(hasta) ? hasta : null;

  // Un rango al revés —`desde` posterior a `hasta`— no devuelve nada, y una
  // pantalla vacía por un rango imposible se lee como "este proyecto no tiene
  // movimientos". Se descarta el rango entero, que es lo único que no miente.
  // Se comparan las cadenas directamente: son ISO, e ISO ordena.
  if (desdeValido && hastaValido && desdeValido > hastaValido) {
    desdeValido = null;
    hastaValido = null;
  }

  return {
    partidaId: partida && esUuid(partida) ? partida : null,
    desde: desdeValido,
    hasta: hastaValido,
    busqueda: (busqueda ?? "").trim(),
  };
}

/** El query string de unos filtros. Lo que está en su default no se escribe. */
export function escribirFiltros(filtros: FiltrosTrazabilidad): string {
  const parametros = new URLSearchParams();

  if (filtros.partidaId) parametros.set("partida", filtros.partidaId);
  if (filtros.desde) parametros.set("desde", filtros.desde);
  if (filtros.hasta) parametros.set("hasta", filtros.hasta);
  if (filtros.busqueda) parametros.set("q", filtros.busqueda);

  return parametros.toString();
}

/** ¿Hay algo que limpiar? La página no cuenta: no esconde renglones. */
export function hayFiltros(filtros: FiltrosTrazabilidad): boolean {
  return Boolean(
    filtros.partidaId || filtros.desde || filtros.hasta || filtros.busqueda,
  );
}

/**
 * Qué renglón está expandido. `null` si no viene o si no es un uuid.
 *
 * ---------------------------------------------------------------------------
 * 🚨 Por qué en la URL y no con `<details>`, que es lo que decía el task
 * ---------------------------------------------------------------------------
 * El §9 del task eligió `<details>/<summary>` nativos: cero JavaScript, teclado
 * gratis y varios renglones abiertos a la vez. **No se puede.** HTML no permite
 * que un `<details>` envuelva filas de una tabla —solo cabe *dentro* de una
 * celda—, así que honrarlo obligaba a renunciar al `<table>`, y con él a la
 * alineación de columnas y a la semántica que 455 renglones financieros
 * necesitan para poder escanearse.
 *
 * Y hay un argumento mejor, que sale del propio task: el §6 pide que **un
 * renglón se pueda compartir por liga**, *"que es la mitad del valor de
 * auditoría"*. Un `<details>` abierto no viaja en la URL; esto sí. La contadora
 * puede mandar el enlace del movimiento con su bloque de origen ya abierto, que
 * es exactamente el gesto que la página existe para hacer posible.
 *
 * Lo que se pierde: solo un renglón abierto a la vez, y un viaje al servidor
 * por expansión. Se acepta, y es el mismo trato que ya hace la partida abierta
 * de egresos (`?partida=`), así que las dos pantallas se comportan igual.
 */
export function leerOrigenAbierto(parametros: ParametrosBusqueda): string | null {
  const crudo = primero(parametros.origen);
  return crudo && esUuid(crudo) ? crudo : null;
}

/**
 * El movimiento que pide el botón `[trazar]` de egresos.
 *
 * Es distinto de `?origen=` a propósito, y la diferencia es de responsabilidad:
 * `?origen=` dice *"este renglón, que está en la página que estás viendo, va
 * abierto"*; `?gasto=` dice *"llévame a este movimiento, esté donde esté"* —
 * quien la escribe (`components/egresos/movimientos-de-partida.tsx`) no sabe en
 * qué página cae, y con 455 movimientos en diez páginas casi nunca es la
 * primera.
 *
 * Fundirlas en un solo parámetro habría costado una consulta de ubicación en
 * cada carga de la pantalla, incluida la que solo expande un renglón que ya está
 * a la vista.
 */
export function leerGastoPedido(parametros: ParametrosBusqueda): string | null {
  const crudo = primero(parametros.gasto);
  return crudo && esUuid(crudo) ? crudo : null;
}

/**
 * El query string de una vista: los filtros, más la página y el renglón
 * abierto cuando no son los de por omisión.
 *
 * **Una sola función para todas las ligas de la pantalla** —la de expandir, la
 * de cerrar, las del paginador y la del CSV—, porque el modo natural de romper
 * esta página es que una de ellas se olvide de arrastrar los filtros: el usuario
 * filtra, pasa a la página 2 y aterriza en los 455 movimientos otra vez, sin que
 * nada avise.
 */
export function enlaceDeVista(
  filtros: FiltrosTrazabilidad,
  opciones: { pagina?: number; origen?: string | null } = {},
): string {
  const parametros = new URLSearchParams(escribirFiltros(filtros));

  // La página 1 no se escribe: es el default y ensuciaría la liga que se
  // comparte.
  if (opciones.pagina && opciones.pagina > 1) {
    parametros.set("pagina", String(opciones.pagina));
  }
  if (opciones.origen) parametros.set("origen", opciones.origen);

  const cadena = parametros.toString();
  return cadena ? `?${cadena}` : "";
}

/**
 * La página pedida, 1 si no se entiende.
 *
 * Se acota por arriba en el llamador y no aquí: cuántas páginas hay depende del
 * conteo, que es una consulta. Aquí solo se descarta lo que no es un entero
 * positivo — incluido `0`, que produciría un `offset` negativo.
 */
export function leerPagina(parametros: ParametrosBusqueda): number {
  const crudo = primero(parametros.pagina);
  if (!crudo || !/^\d+$/.test(crudo)) return 1;

  const numero = Number(crudo);
  return Number.isSafeInteger(numero) && numero >= 1 ? numero : 1;
}

/** Cuántas páginas caben. Cero movimientos es una página, la vacía. */
export function totalPaginas(movimientos: number): number {
  return Math.max(1, Math.ceil(movimientos / POR_PAGINA));
}

/**
 * El `offset` de una página **ya acotada**.
 *
 * Recibe el total para no devolver el offset de una página que no existe: quien
 * pega `?pagina=999` tiene que aterrizar en la última con renglones, no en una
 * vacía que se lee como "no hay movimientos".
 */
export function saltoDePagina(pagina: number, movimientos: number): number {
  const ultima = totalPaginas(movimientos);
  return (Math.min(pagina, ultima) - 1) * POR_PAGINA;
}

/**
 * Las columnas del CSV, en orden.
 *
 * Son las de la pantalla **más el bloque de origen completo**. No es
 * incoherencia: en la tabla, mostrar el origen en los 50 renglones costaría la
 * legibilidad que hace posible escanearlos; en un archivo que se abre en Excel
 * para conciliar, es justo la columna por la que se abre.
 */
export const COLUMNAS_CSV = [
  "fecha",
  "concepto",
  "partida",
  "tercero",
  "monto",
  "origen",
  "archivo",
  "hoja",
  "fila",
  "perfil_mapeo",
  "perfil_version",
  "business_key",
] as const;

/**
 * El cuerpo del CSV de trazabilidad.
 *
 * 🚨 **Vive aquí y no dentro del route handler, y esa es la corrección.** Estaba
 * en la ruta, con sus funciones sin exportar, así que **ninguna prueba podía
 * tocarlo**: el code review comprobó que exportar solo la primera página, o
 * ignorar los filtros, pasaba la batería completa. Un CSV es el documento con el
 * que la contadora concilia; era la superficie menos protegida del task y la que
 * más caro sale equivocar.
 *
 * Puro: recibe filas ya consultadas y devuelve texto. Sin conexión, sin sesión y
 * sin decidir qué filas son — eso lo hizo la ruta, con las mismas funciones que
 * la pantalla.
 */
export function csvDeTrazabilidad(
  movimientos: readonly MovimientoTrazable[],
): string {
  const renglones = movimientos.map((m) =>
    [
      texto(m.fecha),
      texto(m.concepto),
      texto(m.partida),
      texto(m.beneficiario),
      numero(m.monto),
      texto(m.origen),
      texto(m.nombre_archivo),
      texto(m.hoja),
      texto(m.fila),
      texto(m.perfil_mapeo),
      numero(m.perfil_version),
      texto(m.business_key),
    ].join(","),
  );

  // BOM al frente: sin él, Excel en Windows lee "Comercialización" como
  // "ComercializaciÃ³n". El archivo va a acabar en el Excel de la contadora.
  return `﻿${[COLUMNAS_CSV.join(","), ...renglones].join("\r\n")}\r\n`;
}

/**
 * El nombre del archivo, **con los filtros dentro**.
 *
 * La contadora exporta todo, luego exporta una partida, y con el nombre anterior
 * le quedaban dos archivos que solo se distinguían por el `(1)` que les pone el
 * navegador — sobre documentos de conciliación de 455 y de 46 renglones. Es
 * justo la ambigüedad que esta pantalla existe para eliminar.
 *
 * La partida va por su etiqueta y no por su uuid: el archivo lo lee una persona.
 */
export function nombreDelCsv(
  proyecto: string,
  filtros: FiltrosTrazabilidad,
  partida: string | null,
  hoy: string,
): string {
  const partes = ["trazabilidad", proyecto];

  if (partida) partes.push(partida);
  if (filtros.desde || filtros.hasta) {
    partes.push(`${filtros.desde ?? "inicio"}_${filtros.hasta ?? "hoy"}`);
  }
  if (filtros.busqueda) partes.push(filtros.busqueda);

  partes.push(hoy);

  // 🚨 Se sanea AQUÍ y no en quien llama, y no es comodidad: este nombre va a un
  // `Content-Disposition`, o sea a una cabecera HTTP, y `filtros.busqueda` es
  // texto que el usuario teclea. Una comilla o un salto de línea ahí es
  // inyección de cabecera. Dejarlo en manos del llamador es exactamente cómo se
  // olvida: la versión anterior saneaba el proyecto y la partida y **no la
  // búsqueda**.
  return `${partes.map(paraNombreDeArchivo).filter(Boolean).join("-")}.csv`;
}
