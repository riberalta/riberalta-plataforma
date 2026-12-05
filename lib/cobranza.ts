import { numero, texto } from "./csv.ts";
import type { ParametrosBusqueda } from "./inventario.ts";
import type {
  MesDeCobranzaDelProyecto,
  UnidadDeCobranza,
} from "./queries/lectura.ts";
import { quitarAcentos } from "./texto.ts";

/**
 * Las reglas de la página de cobranza — task 006.
 *
 * Lógica pura, sin conexión ni `next/headers`. **La comparten la pantalla y el
 * route handler que exporta el CSV**, que es lo que hace cierta la promesa de
 * que el archivo trae lo que la pantalla mostró. Este proyecto ya rompió esa
 * promesa dos veces —el CSV del inventario en el 005, el de egresos en el 007— y
 * el code review del 008 la encontró rompiéndose por tercera vez.
 *
 * ---------------------------------------------------------------------------
 * Aquí SÍ se filtra en TypeScript, y por qué está bien
 * ---------------------------------------------------------------------------
 * Al revés que en trazabilidad, estos filtros se aplican sobre filas ya traídas.
 * Es legítimo porque el universo es chico y acotado —los meses del proyecto y
 * sus 30 unidades, no 455 movimientos paginados— y porque **filtrar, ordenar y
 * buscar sobre filas ya computadas es exactamente el cómputo que la regla 1
 * admite**. Ninguna función de este archivo suma, divide ni promedia.
 *
 * La banda de totales es la prueba: muestra el proyecto entero y **no se
 * recalcula sobre lo filtrado**, porque eso sí sería agregar en la aplicación.
 */

// ---------------------------------------------------------------------------
// Qué unidades entran a la tabla
// ---------------------------------------------------------------------------

/**
 * Las que tienen venta registrada.
 *
 * 🚨 **Una unidad disponible se deja fuera a propósito.** Su `por_cobrar` es el
 * precio de lista completo —nadie ha pagado nada porque nadie la ha comprado— y
 * en una tabla de cobranza eso se lee como **deuda**. Sumado en la cabeza de
 * quien mira, convierte inventario sin vender en cartera vencida.
 *
 * 🚨 **Y una CANCELADA tampoco entra**, aunque hoy no exista ninguna. El
 * producto ya tomó esa postura: `lib/etiquetas.ts` la pinta en neutro junto a
 * `disponible` porque *"una unidad cancelada es un renglón sin venta, no una
 * alerta"*, y `v_inventario` no la cuenta entre las vendidas. Dejarla aquí
 * inventaría cartera sobre una venta que ya no existe — el mismo engaño que con
 * las disponibles, con el agravante de que su `cobrado` sí es dinero que entró y
 * confundiría la lectura del renglón.
 *
 * Lo levantó el code review: el filtro decía `!== "disponible"` y el enum
 * `canonico.estatus_venta` tiene seis valores, no dos.
 *
 * Es regla de presentación y no de datos, y por eso vive aquí y no en la vista:
 * `v_cobranza_unidad` tiene que poder responder por las 30.
 */
/**
 * Estatus que NO tienen venta registrada: `disponible` y `cancelada`
 * (migración 009/013). `aportada` (050, task 066) no está aquí a propósito:
 * depende de si tiene plan de pagos (ver `conVentaRegistrada`).
 */
export const ESTATUS_SIN_VENTA: readonly string[] = ["disponible", "cancelada"];

/**
 * Formas de pago que NO son caja (migración 050): valor recibido en especie o
 * por permuta. Espejo de `coalesce(forma_pago, '') not in ('especie','permuta')`
 * que filtran `v_unidades.cobrado`, `v_cobranza`, `v_cobranza_mensual`,
 * `v_flujo_mensual` y `v_caja_por_cuenta`. La aplicación no suma con esto
 * (regla 2): sirve para etiquetar y para que la prueba pura ancle el criterio.
 */
export const FORMAS_DE_PAGO_SIN_CAJA: readonly string[] = ["especie", "permuta"];

export function esPagoEnCaja(formaPago: string | null | undefined): boolean {
  return !FORMAS_DE_PAGO_SIN_CAJA.includes(formaPago ?? "");
}

/**
 * 🚨 Una unidad `aportada` es una permuta: el dueño del terreno la recibe a
 * cambio del terreno. Si NO tiene plan de pagos (`pactado_total` null en
 * `v_cobranza_unidad`: "no se sabe", no "no debía nada") no hay comprador que
 * pague ni nada por cobrar, y dejarla en la tabla la mostraría como una venta
 * con cero avance: se excluye. Pero una aportada CON plan (permuta con pago
 * complementario, como la 8A de RD71) sí tiene `por_cobrar > 0` en la vista y
 * `v_valor_proyecto.por_cobrar` la suma: tiene que estar en la tabla y en la
 * herramienta del asistente, o la tabla no cuadra con el total.
 */
export function conVentaRegistrada(
  unidades: readonly UnidadDeCobranza[],
): UnidadDeCobranza[] {
  return unidades.filter(
    (u) =>
      !ESTATUS_SIN_VENTA.includes(u.estatus) &&
      !(u.estatus === "aportada" && u.pactado_total === null),
  );
}

// ---------------------------------------------------------------------------
// El estado de la tabla mensual
// ---------------------------------------------------------------------------

/**
 * ¿Hay plan de pagos cargado?
 *
 * **Se responde con el dato y no con una bandera de configuración**, y se
 * responde sobre las filas ya traídas —no con una consulta de conteo aparte—
 * por la misma razón que `hayBaseline()` en egresos: dos consultas son dos
 * instantes, y si el plan desapareciera entre una y otra la pantalla pintaría
 * columnas vacías afirmando un descuadre que no existe.
 *
 * Hoy devuelve `false`: los 205 renglones traen `programado = 0`. El día que la
 * contadora suba el plan, la tabla gana **Programado** y **Diferencia** y el
 * banner desaparece **sin tocar código**. Eso distingue un estado vacío diseñado
 * de uno parchado.
 */
export function hayPlanDePagos(
  meses: readonly MesDeCobranzaDelProyecto[],
): boolean {
  return meses.some((m) => m.programado > 0);
}

// ---------------------------------------------------------------------------
// La reconciliación del millón
// ---------------------------------------------------------------------------

export type Reconciliacion = {
  /** Cuántos pagos entraron, en total. */
  pagos: number;
  /** Lo que entró, aplicado o no. */
  recibido: number;
  /** Lo que está aplicado a una unidad. */
  aplicado: number;
  /** Lo que entró y no está aplicado a ninguna. */
  sinAplicar: number;
  /** Cuántos pagos son. */
  pagosSinUnidad: number;
  /** ¿Hay algo que reconciliar? */
  hayDescuadre: boolean;
};

/**
 * 🚨 El corazón de este task.
 *
 * Hay un pago de $1,000,000.00 del 21-feb-2024 que no está aplicado a ninguna
 * unidad —`BD_Ingresos` fila 241, con el cliente identificado y el departamento
 * en "Averiguar"—. Por eso el dashboard dice $227,393,628.03 de cobrado y la
 * cobranza suma $228,393,628.03.
 *
 * **La diferencia entre que el cliente descubra ese descuadre y que la
 * aplicación se lo señale es todo el valor de esta pantalla.** Con un riesgo de
 * proyecto que es de confianza y no técnico, eso no es una nota al pie: es la
 * demo.
 *
 * ⚠️ Las cifras salen de columnas de `v_cobranza_mensual` —`recibido` y
 * `recibido_sin_unidad`— y aquí se acumulan renglón por renglón. Sumar columnas
 * ya agregadas por SQL no es calcular una métrica: es lo mismo que hace el
 * `tfoot` de cualquier tabla del producto.
 *
 * **`aplicado` sí se deriva restando, aquí en TypeScript.** La versión anterior
 * de este comentario afirmaba lo contrario —que salía de su propia columna— y
 * era falso: esa columna no existe en la vista. Lo levantó el code review, y
 * vale corregirlo en vez de borrarlo porque la diferencia importa: al ser una
 * resta nuestra, **la identidad `recibido = aplicado + sinAplicar` es
 * tautológica y no demuestra nada**. Lo que sí demuestra algo es contrastar
 * `aplicado` contra la suma del `cobrado` de las unidades, que viene por otro
 * camino — y eso es lo que hace `pruebas:transporte` §8.
 */
export function reconciliar(
  meses: readonly MesDeCobranzaDelProyecto[],
): Reconciliacion {
  let pagos = 0;
  let recibido = 0;
  let sinAplicar = 0;
  let pagosSinUnidad = 0;

  for (const mes of meses) {
    pagos += mes.pagos;
    recibido += mes.recibido;
    sinAplicar += mes.recibido_sin_unidad;
    pagosSinUnidad += mes.pagos_sin_unidad;
  }

  return {
    pagos,
    recibido,
    aplicado: recibido - sinAplicar,
    sinAplicar,
    pagosSinUnidad,
    hayDescuadre: pagosSinUnidad > 0,
  };
}

// ---------------------------------------------------------------------------
// Filtros
// ---------------------------------------------------------------------------

export type FiltrosCobranza = {
  /** Mes ISO `YYYY-MM-01`, o null. */
  mes: string | null;
  /** Texto libre contra la etiqueta de unidad y el nombre del cliente. */
  busqueda: string;
};

export const FILTROS_INICIALES: FiltrosCobranza = { mes: null, busqueda: "" };

function primero(valor: string | string[] | undefined): string | null {
  if (Array.isArray(valor)) return valor[0] ?? null;
  return valor ?? null;
}

/** Primer día de un mes, que es como los guarda `date_trunc`. */
export function esMesIso(valor: string): boolean {
  return /^\d{4}-\d{2}-01$/.test(valor) && !Number.isNaN(Date.parse(valor));
}

export function leerFiltros(parametros: ParametrosBusqueda): FiltrosCobranza {
  const mes = primero(parametros.mes);
  const busqueda = primero(parametros.q);

  return {
    // Un mes que no tiene forma de mes se descarta en vez de esconder renglones:
    // un filtro que no se entiende no acota. (Aquí no llega a la base —el
    // filtrado es en TypeScript— pero la regla es la misma y conviene que las
    // dos pantallas se comporten igual.)
    mes: mes && esMesIso(mes) ? mes : null,
    busqueda: (busqueda ?? "").trim(),
  };
}

export function escribirFiltros(filtros: FiltrosCobranza): string {
  const parametros = new URLSearchParams();
  if (filtros.mes) parametros.set("mes", filtros.mes);
  if (filtros.busqueda) parametros.set("q", filtros.busqueda);
  return parametros.toString();
}

export function hayFiltros(filtros: FiltrosCobranza): boolean {
  return Boolean(filtros.mes || filtros.busqueda);
}

/** La liga a la exportación o a la propia pantalla, con los filtros puestos. */
export function enlaceDeVista(filtros: FiltrosCobranza): string {
  const cadena = escribirFiltros(filtros);
  return cadena ? `?${cadena}` : "";
}

/**
 * La búsqueda, sin acentos y sin mayúsculas.
 *
 * `quitarAcentos` en las dos puntas: la contadora teclea "pena" y el cliente se
 * llama "Peña". Es la misma función que usa el inventario — que un filtro
 * encuentre distinto según la pantalla sería su propia clase de mentira.
 */
function coincide(texto: string | null, busqueda: string): boolean {
  if (!texto) return false;
  return quitarAcentos(texto).toLowerCase().includes(busqueda);
}

export function filtrarMeses(
  meses: readonly MesDeCobranzaDelProyecto[],
  filtros: FiltrosCobranza,
): MesDeCobranzaDelProyecto[] {
  // ⚠️ La búsqueda **no acota la tabla mensual**: busca por cliente y por
  // unidad, y un mes no tiene ni una ni otra. Acotarla igual dejaría la tabla A
  // vacía cada vez que alguien busca un nombre, que se leería como "en ningún
  // mes entró dinero de este cliente" — una afirmación que la pantalla no puede
  // sostener con lo que tiene.
  if (!filtros.mes) return [...meses];
  return meses.filter((m) => m.mes === filtros.mes);
}

export function filtrarUnidades(
  unidades: readonly UnidadDeCobranza[],
  filtros: FiltrosCobranza,
): UnidadDeCobranza[] {
  if (!filtros.busqueda) return [...unidades];

  const busqueda = quitarAcentos(filtros.busqueda).toLowerCase();
  return unidades.filter(
    (u) => coincide(u.etiqueta, busqueda) || coincide(u.cliente, busqueda),
  );
}

// ---------------------------------------------------------------------------
// El cableado, en un solo lugar
// ---------------------------------------------------------------------------

export type VistaDeCobranza = {
  /** Del proyecto ENTERO, con filtros o sin ellos. */
  reconciliacion: Reconciliacion;
  /** Lo que pinta la tabla mensual. */
  mesesVisibles: MesDeCobranzaDelProyecto[];
  /** Lo que pinta la tabla por unidad. */
  unidadesVisibles: UnidadDeCobranza[];
  /** Del proyecto entero, para que el banner y la tabla no discrepen. */
  conPlan: boolean;
  filtrado: boolean;
};

/**
 * 🚨 Qué se reconcilia y qué se filtra — la decisión que esta pantalla no puede
 * equivocar, en una función que se puede probar.
 *
 * ---------------------------------------------------------------------------
 * Por qué existe
 * ---------------------------------------------------------------------------
 * Vivía como cuatro líneas sueltas repetidas en `page.tsx` y en la ruta del CSV,
 * y el code review lo señaló: **cambiar `reconciliar(meses)` por
 * `reconciliar(mesesVisibles)` es una línea, y no había una sola prueba que
 * fallara.** El efecto de esa línea: alguien filtra enero-2024 y el pie afirma
 * "Recibido total $3,000,000 = aplicado $3,000,000 + sin aplicar $0" — el millón
 * desaparece de la pantalla que existe para señalarlo, con la autoridad de una
 * cifra al pie de una tabla.
 *
 * ---------------------------------------------------------------------------
 * La regla, dicha una vez
 * ---------------------------------------------------------------------------
 * **Se reconcilia sobre TODO y se filtra solo lo que se pinta.** La
 * reconciliación es una afirmación sobre el proyecto: filtrar un mes no hace que
 * el millón sin aplicar deje de existir. Lo mismo `conPlan`, que decide el
 * banner y las columnas a la vez y por tanto tiene que salir del mismo conjunto
 * en los dos lados.
 */
export function vistaDeCobranza(
  meses: readonly MesDeCobranzaDelProyecto[],
  unidades: readonly UnidadDeCobranza[],
  filtros: FiltrosCobranza,
): VistaDeCobranza {
  return {
    reconciliacion: reconciliar(meses),
    conPlan: hayPlanDePagos(meses),
    mesesVisibles: filtrarMeses(meses, filtros),
    unidadesVisibles: filtrarUnidades(conVentaRegistrada(unidades), filtros),
    filtrado: hayFiltros(filtros),
  };
}

// ---------------------------------------------------------------------------
// Totales y subtotales al pie — task 055
// ---------------------------------------------------------------------------
//
// Mismo criterio que `reconciliar()`: sumar columnas que SQL ya agregó, como
// el `tfoot` de cualquier tabla. Aquí además el total tiene que ser el de **lo
// que se ve** (la pantalla filtra por mes y búsqueda), y eso no lo puede dar una
// vista del proyecto entero. Se suma en centavos enteros: con flotantes,
// 100.1 + 200.2 da 300.29999… y el pie no cuadraría con sus renglones.

const aCentavos = (pesos: number) => Math.round(pesos * 100);
const aPesos = (centavos: number) => centavos / 100;

export type TotalDeMeses = {
  pagos: number;
  programado: number;
  recibido: number;
  diferencia: number;
};

/** Suma de los meses visibles: pagos, programado, recibido y diferencia. */
export function totalDeMeses(meses: readonly MesDeCobranzaDelProyecto[]): TotalDeMeses {
  let pagos = 0;
  let programado = 0;
  let recibido = 0;
  let diferencia = 0;
  for (const m of meses) {
    pagos += m.pagos;
    programado += aCentavos(m.programado);
    recibido += aCentavos(m.recibido);
    diferencia += aCentavos(m.diferencia);
  }
  return {
    pagos,
    programado: aPesos(programado),
    recibido: aPesos(recibido),
    diferencia: aPesos(diferencia),
  };
}

export type SubtotalDeAnio = {
  anio: string;
  /** El último renglón del año en el orden de la tabla: debajo va el subtotal. */
  ultimoMes: string;
  total: TotalDeMeses;
};

/**
 * Subtotal por año, en el orden en que llegan los meses (del más reciente al
 * más antiguo). Con un solo año no hay subtotales: repetirían el total.
 */
export function subtotalesPorAnio(
  meses: readonly MesDeCobranzaDelProyecto[],
): SubtotalDeAnio[] {
  const grupos: { anio: string; meses: MesDeCobranzaDelProyecto[] }[] = [];
  for (const m of meses) {
    const anio = m.mes.slice(0, 4);
    const ultimo = grupos.at(-1);
    if (ultimo?.anio === anio) ultimo.meses.push(m);
    else grupos.push({ anio, meses: [m] });
  }
  if (grupos.length < 2) return [];
  return grupos.map((g) => ({
    anio: g.anio,
    ultimoMes: g.meses[g.meses.length - 1].mes,
    total: totalDeMeses(g.meses),
  }));
}

export type TotalDeUnidades = {
  /** null si alguna unidad visible no tiene precio: no se suma a medias. */
  precio_lista: number | null;
  cobrado: number;
  /** Σ `cobrado_especie` (migración 050). */
  cobrado_especie: number;
  /**
   * Solo lo que se debe (`por_cobrar` > 0). Un sobrepago no es un abono a la
   * deuda de otra unidad: restarlo escondería cartera real (code review 055).
   */
  por_cobrar: number | null;
  /** Lo que se pagó de más, como cifra positiva; 0 si nadie pagó de más. */
  sobrepagos: number;
  /**
   * Task 057. Σ `debia_a_hoy` de las unidades **que tienen plan de pagos**.
   *
   * ⚠️ Regla distinta a la de `precio_lista`: aquí un null NO contamina la
   * suma. Un `debia_a_hoy = null` no es un dato que falte, es "esta unidad no
   * tiene calendario pactado cargado" (PJ-02 apartada, 101), y hoy eso es lo
   * normal en varias unidades. Si un solo null tumbara el pie, la cifra que
   * Alberto pidió no se vería nunca. Es null solo si NINGUNA unidad tiene plan.
   */
  debia_a_hoy: number | null;
  /**
   * Σ de las `diferencia` negativas, como cifra positiva. "El total de atraso
   * solo suma unidades atrasadas" — pie de la captura de Alberto: un adelanto
   * de una unidad no tapa el atraso de otra.
   */
  atraso: number;
  /** Σ de las `diferencia` positivas; 0 si nadie va adelantado. */
  adelanto: number;
};

/** Suma de las unidades visibles. Una columna con algún null da null. */
export function totalDeUnidades(unidades: readonly UnidadDeCobranza[]): TotalDeUnidades {
  let precio: number | null = 0;
  let cobrado = 0;
  let especie = 0;
  let porCobrar: number | null = 0;
  let sobrepagos = 0;
  let debia: number | null = null;
  let atraso = 0;
  let adelanto = 0;
  for (const u of unidades) {
    precio = precio === null || u.precio_lista === null ? null : precio + aCentavos(u.precio_lista);
    cobrado += aCentavos(u.cobrado);
    especie += aCentavos(u.cobrado_especie);
    if (u.por_cobrar !== null && u.por_cobrar < 0) sobrepagos -= aCentavos(u.por_cobrar);
    else porCobrar = porCobrar === null || u.por_cobrar === null ? null : porCobrar + aCentavos(u.por_cobrar);
    if (u.debia_a_hoy !== null) debia = (debia ?? 0) + aCentavos(u.debia_a_hoy);
    if (u.diferencia !== null && u.diferencia < 0) atraso -= aCentavos(u.diferencia);
    else if (u.diferencia !== null) adelanto += aCentavos(u.diferencia);
  }
  return {
    precio_lista: precio === null ? null : aPesos(precio),
    cobrado: aPesos(cobrado),
    cobrado_especie: aPesos(especie),
    por_cobrar: porCobrar === null ? null : aPesos(porCobrar),
    sobrepagos: aPesos(sobrepagos),
    debia_a_hoy: debia === null ? null : aPesos(debia),
    atraso: aPesos(atraso),
    adelanto: aPesos(adelanto),
  };
}

// ---------------------------------------------------------------------------
// Cómo se pinta la diferencia contra lo pactado — task 057
// ---------------------------------------------------------------------------

export type ClaseDeDiferencia = "atraso" | "adelanto" | "al_corriente" | "sin_plan";

/** Por debajo de medio centavo no hay diferencia: es ruido de redondeo. */
const MEDIO_CENTAVO = 0.005;

/**
 * La regla de color de "Atraso / adelanto", en un solo lugar para que la tabla
 * y las pruebas no la escriban dos veces.
 *
 * - `sin_plan`: `null` — la unidad no tiene calendario pactado, no se sabe.
 * - `al_corriente`: 0 (o menos de medio centavo de diferencia).
 * - `atraso`: cobró menos de lo que debía (negativo).
 * - `adelanto`: cobró más de lo que debía (positivo).
 */
export function claseDeDiferencia(diferencia: number | null): ClaseDeDiferencia {
  if (diferencia === null) return "sin_plan";
  if (Math.abs(diferencia) < MEDIO_CENTAVO) return "al_corriente";
  return diferencia < 0 ? "atraso" : "adelanto";
}

// ---------------------------------------------------------------------------
// Cómo se pinta un sobrepago
// ---------------------------------------------------------------------------

/**
 * ¿Este `por_cobrar` es sobrepago?
 *
 * Cinco unidades lo tienen negativo —la mayor, P1-05, con −$7,249,469.00—.
 * **Un negativo aquí no es deuda: es que pagaron de más**, y pintarlo con el
 * color de "debe" invertiría el significado del renglón más llamativo de la
 * tabla. Va con `success` y con el signo explícito.
 */
export function esSobrepago(porCobrar: number | null): boolean {
  return porCobrar !== null && porCobrar < 0;
}

// ---------------------------------------------------------------------------
// El CSV
// ---------------------------------------------------------------------------

export const COLUMNAS_MESES = ["mes", "pagos", "recibido"] as const;
export const COLUMNAS_MESES_CON_PLAN = [
  "mes",
  "pagos",
  "programado",
  "recibido",
  "diferencia",
] as const;

export const COLUMNAS_UNIDADES = [
  "unidad",
  "cliente",
  "estatus",
  "unidades_fisicas",
  "precio_lista",
  "cobrado",
  "por_cobrar",
  // Task 057: contrato vs pagado. `diferencia` negativa = atraso, positiva =
  // adelanto; las dos cifras vacías cuando la unidad no tiene plan cargado.
  "tiene_contrato",
  "debia_a_hoy",
  "diferencia",
  "avance_pct",
  // Migración 050: lo recibido en especie/permuta. `cobrado` es solo caja.
  // Al final para no mover las demás columnas; en el CSV va siempre.
  "cobrado_especie",
] as const;

/** ¿Alguna unidad recibió algo en especie? Decide si la tabla pinta "En especie". */
export function hayEspecie(unidades: readonly UnidadDeCobranza[]): boolean {
  return unidades.some((u) => u.cobrado_especie > 0);
}

/**
 * El archivo con el que se concilia.
 *
 * ---------------------------------------------------------------------------
 * Lleva encabezado de procedencia, y no es adorno
 * ---------------------------------------------------------------------------
 * Un CSV se reenvía por correo, se abre semanas después y se compara contra otra
 * cosa. Sin decir de qué proyecto es, de cuándo, de qué vistas sale y **con qué
 * filtros se generó**, es un montón de números sin autoridad — y este producto
 * existe para que las cifras se puedan creer.
 *
 * ⚠️ Y lleva la nota de reconciliación **dentro del archivo**. En pantalla el
 * descuadre del millón se ve en el pie de la tabla; en el archivo, sin esa nota,
 * la suma de la columna `cobrado` no cuadraría con el recibido total y quien
 * concilie pensaría que le faltan renglones. La pantalla se lo señala; el
 * archivo tiene que señalárselo también.
 */
export function csvDeCobranza(
  proyecto: string,
  corte: string,
  filtros: FiltrosCobranza,
  meses: readonly MesDeCobranzaDelProyecto[],
  unidades: readonly UnidadDeCobranza[],
  reconciliacion: Reconciliacion,
): string {
  const conPlan = hayPlanDePagos(meses);

  const encabezado = [
    `# Cobranza — ${texto(proyecto)}`,
    `# Corte: ${corte}`,
    "# Origen: lectura.v_cobranza_mensual y lectura.v_cobranza_unidad",
    `# Filtros: ${
      hayFiltros(filtros)
        ? [
            filtros.mes ? `mes=${filtros.mes}` : null,
            filtros.busqueda ? `busqueda=${texto(filtros.busqueda)}` : null,
          ]
            .filter(Boolean)
            .join(" ")
        : "ninguno"
    }`,
    "# Contiene nombres de compradores.",
  ];

  if (reconciliacion.hayDescuadre) {
    // ⚠️ `.toFixed(2)` y no interpolación cruda. Estos tres números salen de
    // acumular `number` de JS sobre `numeric` de Postgres, y a magnitudes de
    // $2×10⁸ con centavos eso imprime `213821134.92999986` la mayoría de las
    // veces — medido por el code review. La pantalla se salva porque
    // `formatoMoneda` pasa por `Intl`; **el archivo no**, y es justamente el que
    // se abre para conciliar.
    encabezado.push(
      `# Reconciliación: recibido ${reconciliacion.recibido.toFixed(2)} = ` +
        `aplicado a unidades ${reconciliacion.aplicado.toFixed(2)} + sin aplicar ` +
        `${reconciliacion.sinAplicar.toFixed(2)} en ${reconciliacion.pagosSinUnidad} pago(s).`,
      "# Los pagos sin unidad NO aparecen en la tabla por unidad. Es la razón " +
        "de que su columna `cobrado` sume menos que el recibido total.",
    );
  }

  const columnasMeses = conPlan ? COLUMNAS_MESES_CON_PLAN : COLUMNAS_MESES;

  const tablaMeses = [
    "",
    "## Recibido por mes",
    columnasMeses.join(","),
    ...meses.map((m) =>
      (conPlan
        ? [
            texto(m.mes),
            numero(m.pagos),
            numero(m.programado),
            numero(m.recibido),
            numero(m.diferencia),
          ]
        : [texto(m.mes), numero(m.pagos), numero(m.recibido)]
      ).join(","),
    ),
  ];

  const tablaUnidades = [
    "",
    "## Avance por unidad",
    COLUMNAS_UNIDADES.join(","),
    ...unidades.map((u) =>
      [
        texto(u.etiqueta),
        texto(u.cliente),
        texto(u.estatus),
        numero(u.unidades_fisicas),
        numero(u.precio_lista),
        numero(u.cobrado),
        numero(u.por_cobrar),
        u.tiene_contrato ? "si" : "no",
        numero(u.debia_a_hoy),
        numero(u.diferencia),
        numero(u.avance_pct),
        numero(u.cobrado_especie),
      ].join(","),
    ),
  ];

  // BOM al frente: lo va a abrir Excel.
  return `\ufeff${[...encabezado, ...tablaMeses, ...tablaUnidades].join("\r\n")}\r\n`;
}
