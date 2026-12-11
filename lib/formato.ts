/**
 * Cómo se ve un peso en toda la aplicación.
 *
 * Una sola fuente de verdad a propósito: si cada pantalla eligiera sus
 * decimales, la cifra en pantalla dejaría de ser idéntica a la del Excel de la
 * contadora, y ahí se pierde la conciliación.
 *
 * Este módulo NO calcula. Su única aritmética es la división entre un millón del
 * KPI abreviado, que es presentación.
 */

/**
 * Lo que se muestra cuando no hay dato. Un `null` no es un cero.
 *
 * Se exporta porque las celdas de la tabla también lo pintan directamente, sin
 * pasar por un formateador —un canal o un cliente ausentes son texto, no cifra—
 * y tenerlo dos veces era que el símbolo cambiara en un sitio y no en el otro.
 */
export const GUION = "—";

/*
 * 🚨 Decisión de Alex, 12-oct-2026 (noche): en pantalla, **ninguna cifra que no
 * sea porcentaje lleva decimales** — "les quita formato y nada más confunde".
 * Pesos, m² y precio/m² se redondean al entero. Los porcentajes (y los
 * múltiplos como el MOIC, que son una razón) conservan dos decimales.
 *
 * Solo es presentación: la base, las vistas, la compuerta, las exportaciones
 * CSV y el asistente siguen al centavo. La cifra exacta sigue disponible donde
 * se exporta.
 */
const moneda = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const numero = new Intl.NumberFormat("es-MX", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Porcentajes y razones (MOIC): dos decimales, la única excepción. */
const dosDecimales = new Intl.NumberFormat("es-MX", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const millones = new Intl.NumberFormat("es-MX", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/**
 * Conteos: departamentos, movimientos, partidas.
 *
 * Desde el 12-oct-2026 `formatoNumero` también va sin decimales; se queda
 * aparte por claridad de intención (un conteo nunca tuvo decimales).
 */
const entero = new Intl.NumberFormat("es-MX", {
  maximumFractionDigits: 0,
});

/** Menos tipográfico (U+2212), no el guion del teclado. */
const MENOS = "−";

/**
 * La zona del negocio.
 *
 * El proyecto está en México y el cliente captura desde México, así que "hoy"
 * es hoy en México, no en el reloj del servidor —que en Vercel es UTC— ni en el
 * de la máquina de quien teclea.
 */
const ZONA = "America/Mexico_City";

type Cifra = number | null | undefined;

/** Devuelve el número solo si es utilizable; si no, null. */
function finito(valor: Cifra): number | null {
  return valor == null || !Number.isFinite(valor) ? null : valor;
}

export function formatoMoneda(valor: Cifra): string {
  const n = finito(valor);
  return n == null ? GUION : moneda.format(n).replace("-", MENOS);
}

export function formatoNumero(valor: Cifra): string {
  const n = finito(valor);
  return n == null ? GUION : numero.format(n);
}

/** Un múltiplo (MOIC): `1.98×`. Es una razón, como un porcentaje: conserva dos decimales. */
export function formatoMultiplo(valor: Cifra): string {
  const n = finito(valor);
  return n == null ? GUION : `${dosDecimales.format(n)}×`;
}

const porcentajePreciso = new Intl.NumberFormat("es-MX", {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

/**
 * El porcentaje con los cuatro decimales que devuelve la vista.
 *
 * Para el tooltip, no para la tarjeta: el margen de Ahuehuetes es 17.7955 % y
 * `formatoPorcentaje` lo redondea a 17.80 %. Sin esta ruta, la cifra que se
 * compara contra la compuerta de validación no sería alcanzable desde la UI
 * por ningún camino.
 */
export function formatoPorcentajePreciso(valor: Cifra): string {
  const n = finito(valor);
  return n == null ? GUION : `${porcentajePreciso.format(n)} %`;
}

/** Un conteo, sin decimales. Las unidades no son fraccionarias. */
export function formatoEntero(valor: Cifra): string {
  const n = finito(valor);
  return n == null ? GUION : entero.format(n);
}

/**
 * El porcentaje TRUNCADO a entero, para una celda chica (el alzado de la fachada).
 * Trunca y no redondea: 99.6 % es "99 %", nunca "100 %" (un 100 % dice "cobrado
 * por completo" y no lo está). Es presentación; la cifra exacta vive en la ficha.
 */
export function formatoPorcentajeTruncado(valor: Cifra): string {
  const n = finito(valor);
  return n == null ? GUION : `${entero.format(Math.trunc(n) || 0)} %`;
}

export function formatoPorcentaje(valor: Cifra): string {
  const n = finito(valor);
  // Dos decimales: el margen real de Ahuehuetes es 17.7955 % y con uno solo se
  // pierde la capacidad de casar contra la compuerta de ±5 %.
  return n == null ? GUION : `${dosDecimales.format(n)} %`;
}

/**
 * Cifra abreviada para tarjetas de KPI: `$309.1 M`.
 *
 * Pierde precisión a propósito para que varias cifras quepan en una fila. La
 * exacta vive en la tabla.
 */
export function formatoMonedaKpi(valor: Cifra): string {
  const n = finito(valor);
  return n == null ? GUION : `$${millones.format(n / 1_000_000)} M`;
}

export type CifraConEstilo = {
  texto: string;
  clase: string;
};

/**
 * Un saldo, sin leer nada en su signo.
 *
 * Existe separada de `formatoVariacion` porque **un negativo no siempre es
 * deuda**: cinco unidades de Ahuehuetes tienen `por_cobrar` negativo por
 * sobrepago —la mayor, P1-05 con −$7,249,469.00— y pintarlas en rojo sería
 * mentir.
 */
export function formatoSaldo(valor: Cifra): CifraConEstilo {
  return {
    texto: formatoMoneda(valor),
    clase:
      finito(valor) == null ? "text-muted-foreground" : "text-foreground",
  };
}

/**
 * Una variación porcentual, con signo explícito y color.
 *
 * El signo va siempre, además del color: el color solo no es dato auditable, y
 * quien no distingue rojo de verde se queda sin la información.
 */
export function formatoVariacion(valor: Cifra): CifraConEstilo {
  const n = finito(valor);
  if (n == null) return { texto: GUION, clase: "text-muted-foreground" };

  const signo = n > 0 ? "+" : n < 0 ? MENOS : "±";
  const clase =
    n > 0 ? "text-success" : n < 0 ? "text-destructive" : "text-muted-foreground";

  return { texto: `${signo}${dosDecimales.format(Math.abs(n))} %`, clase };
}

/** Metros cuadrados, sin decimales (decisión del 12-oct-2026). */
export function formatoMetros(valor: Cifra): string {
  const n = finito(valor);
  return n == null ? GUION : `${numero.format(n)} m²`;
}

const fecha = new Intl.DateTimeFormat("es-MX", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  // Sin esto la fecha se corre un día. `fecha_venta` es un `date` de Postgres
  // —un día del calendario, sin hora ni zona—, y PostgREST lo entrega como
  // "2025-03-14", que `new Date()` interpreta como medianoche UTC. Formateado
  // en la zona de la máquina, que en México va seis horas atrás, esa medianoche
  // cae en el día anterior: la escritura del 1-mar se leería "28-feb". El
  // formateador tiene que quedarse en UTC porque el dato nunca salió de ahí.
  timeZone: "UTC",
});

/**
 * Una fecha del calendario, `2025-03-14` → `14 mar 2025`.
 *
 * Devuelve el guion cuando no hay dato **y aun así casi nunca debe llamarse
 * con null**: donde una fecha falta, el detalle de unidad escribe la frase
 * completa —"no viene en la fuente actual"— porque un guion suelto en una
 * columna de fechas se lee como cero. El guion queda como red, no como diseño.
 */
export function formatoFecha(valor: string | null | undefined): string {
  if (!valor) return GUION;

  // Se parte a mano en vez de `new Date(valor)`: así un valor que no sea una
  // fecha ISO no produce "Invalid Date" en pantalla.
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  if (!partes) return GUION;

  const [, anio, mes, dia] = partes;
  const utc = Date.UTC(Number(anio), Number(mes) - 1, Number(dia));
  if (!Number.isFinite(utc)) return GUION;

  return fecha.format(new Date(utc));
}

const fechaHora = new Intl.DateTimeFormat("es-MX", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  // Un `timestamptz` sí es un instante, así que aquí la zona correcta es la
  // del cliente (la contadora está en México), no UTC: lo contrario de
  // `formatoFecha`, que formatea un `date` sin hora.
  timeZone: "America/Mexico_City",
});

/**
 * Un instante, `2026-09-05T18:30:12.345Z` → `05 sep 2026, 12:30`.
 *
 * Para `timestamptz` (`promovida_en`, `terminada_en`, `creado_en`) — el
 * momento en que el sistema hizo algo. Revisión pre-entrega (task 034,
 * 7-sep-2026): esos valores pasaban por `formatoFecha`, que está pensada para
 * un `date` de Postgres y se queda en UTC; una promoción a las 18:30 de
 * México es 00:30 UTC del día siguiente y se mostraba con la fecha de mañana.
 * Y una marca de tiempo del sistema no es una fecha financiera: por eso las
 * pantallas la etiquetan "cargado el", no "al".
 */
export function formatoFechaHora(valor: string | null | undefined): string {
  if (!valor) return GUION;
  const instante = new Date(valor);
  if (!Number.isFinite(instante.getTime())) return GUION;
  return fechaHora.format(instante);
}

const mesLargo = new Intl.DateTimeFormat("es-MX", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Un mes, `2025-03-01` → `mar 2025`.
 *
 * Separada de `formatoFecha` porque `v_cobranza` agrupa con
 * `date_trunc('month', …)`: el día siempre es 01 y **no es un dato**. Pintar
 * "01 mar 2025" en una columna que se llama "Mes" afirma que algo pasó el día
 * primero, y lo único cierto es el mes.
 */
export function formatoMes(valor: string | null | undefined): string {
  if (!valor) return GUION;

  const partes = /^(\d{4})-(\d{2})/.exec(valor);
  if (!partes) return GUION;

  const [, anio, mes] = partes;
  return mesLargo.format(new Date(Date.UTC(Number(anio), Number(mes) - 1, 1)));
}

const diaEnMexico = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: ZONA,
});

/**
 * Hoy en México, `YYYY-MM-DD`.
 *
 * Es el límite de captura de las dos fechas de una unidad, y lo usan tanto el
 * `max` del formulario como la validación de la Server Action: si vivieran en
 * dos sitios, un día se separarían.
 *
 * > **Corregido el 7-ago-2026 por el code review.** Antes era
 * > `new Date().toISOString().slice(0, 10)`, o sea el día en UTC, y el
 * > comentario afirmaba que el error caía del lado seguro. **Es al revés.**
 * > México va seis horas atrás, así que entre las 18:00 y la medianoche el
 * > "hoy" de UTC ya es mañana: durante seis horas cada tarde, la comprobación
 * > de "no puede estar en el futuro" habría aceptado una fecha del día
 * > siguiente. Justo lo que existe para impedir.
 *
 * `en-CA` no es un descuido: es el único locale de la lista que formatea
 * nativamente como `YYYY-MM-DD`, que es lo que Postgres y el `<input
 * type="date">` esperan. La zona es lo que importa; el idioma solo elige el
 * orden de los números.
 */
export function hoyIso(): string {
  return diaEnMexico.format(new Date());
}

export type Sobrepago = CifraConEstilo & {
  /** La palabra que acompaña al monto, o cadena vacía. */
  nota: string;
};

/**
 * El saldo por cobrar de una unidad, con el sobrepago dicho con palabras.
 *
 * La convención del tema es `.neg` → `destructive`, y aquí saldría **al revés**:
 * en esta columna el rojo significa "se debe dinero", y un `por_cobrar`
 * negativo es lo contrario, se recibió de más. Verde tampoco: sugeriría un
 * asunto resuelto, y un sobrepago de siete millones no lo está.
 *
 * Queda neutro, con el signo `−` explícito —el color solo no es dato
 * auditable— y con la palabra al lado. Las cinco unidades que hoy caen aquí
 * son P1-05, PB-01, PB-02, P1-02 y P1-08.
 */
export function formatoPorCobrar(valor: Cifra): Sobrepago {
  const n = finito(valor);

  if (n == null) {
    return { texto: GUION, clase: "text-muted-foreground", nota: "" };
  }
  if (n < 0) {
    return {
      texto: formatoMoneda(n),
      clase: "text-muted-foreground",
      nota: "sobrepago",
    };
  }

  return { texto: formatoMoneda(n), clase: "text-foreground", nota: "" };
}

/** Una suma de `agregarEn()` es null sobre cero filas: se pinta guion, no $0 (task 055). */
export function montoOGuion(monto: number | null): string {
  return monto === null ? GUION : formatoMoneda(monto);
}
