import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  lt,
  lte,
  or,
  type SQL,
} from "drizzle-orm";
// Relativos y con extensión. Desde el task 019 este archivo **ya no importa
// `crearClienteServidor`**, así que no arrastra `next/headers` y se puede cargar
// desde `node --experimental-strip-types`. Es la ganancia lateral del task: toda
// la capa de consultas quedó probable sin levantar Next. No la pierdas
// reintroduciendo un import con alias.
import {
  agregarEn,
  contarEn,
  seleccionarDe,
  type Alcance,
} from "../db/alcance.ts";
import { POR_PAGINA, type FiltrosTrazabilidad } from "../trazabilidad.ts";
import {
  vCajaPorCuentaInLectura,
  vCapitalInLectura,
  vCobranzaInLectura,
  vCobranzaMensualInLectura,
  vCobranzaUnidadInLectura,
  vEgresosPorPartidaInLectura,
  vEstadoCuentaUnidadInLectura,
  vFlujoMensualInLectura,
  vInventarioInLectura,
  vLicenciasAlertaInLectura,
  vPylInLectura,
  vRealVsPresupuestoInLectura,
  vTrazabilidadCobranzaInLectura,
  vTrazabilidadGastosInLectura,
  vUnidadComposicionInLectura,
  vUnidadesInLectura,
  vValorProyectoInLectura,
  vFlujoMensualAcumuladoInLectura,
  vResumenProyectoInLectura,
} from "../db/schema.ts";
import { numero, numeroONull } from "./convertir.ts";
import { exigirId } from "./exigir.ts";

/**
 * Una función por vista de `lectura.*`, sin lógica de cálculo.
 *
 * ---------------------------------------------------------------------------
 * Qué cambió con el task 019
 * ---------------------------------------------------------------------------
 * **Todas reciben un `Alcance` como primer parámetro, y no es decoración.**
 * Antes, el `.eq("proyecto_id", …)` de cada consulta era *selección*: aunque
 * llegara un id ajeno, RLS no devolvía la fila. Ahora la conexión evita RLS, así
 * que ese mismo filtro **es** la autorización — y por eso no lo escribe cada
 * función: lo pone `seleccionarDe()` por dentro, a partir del `Alcance`, y lo
 * que cada función agrega se une con `and`. No hay forma de aflojarlo.
 *
 * Los filtros por proyecto que sí siguen escritos aquí **no son la frontera**:
 * son lo que impide que una unidad del proyecto B se renderice bajo el
 * encabezado del A para alguien que alcanza los dos. Esa razón no cambió.
 *
 * `proyectosVisibles()` no vive aquí: `canonico.proyectos` no es una vista de
 * `lectura.*`, y esa función ya existe en `lib/queries/tenancy.ts` desde el
 * task 003.
 *
 * `numero()` y `numeroONull()` viven en `./convertir.ts`. **La distinción entre
 * los dos es de seguridad de datos, no de estilo** — el porqué completo está en
 * el encabezado de ese archivo, y no se resume aquí para que no se
 * desincronicen. Con `postgres-js` importan más que antes: los `numeric` llegan
 * como cadena.
 */

export type ValorProyecto = {
  proyecto_id: string;
  /** `sum(precio_lista)`. Null si ninguna unidad tiene precio cargado. */
  valor_total: number | null;
  /** Null si ninguna unidad está colocada. */
  vendido: number | null;
  /** Null si el proyecto está 100 % colocado. */
  por_vender: number | null;
  /** Nunca null: `v_unidades` ya aplica `coalesce` por unidad (`009:36`). */
  cobrado: number;
  /** Null cuando `vendido` lo es: NULL − x = NULL. */
  por_cobrar: number | null;
};

export type InventarioProyecto = {
  proyecto_id: string;
  unidades_venta: number;
  unidades_fisicas: number;
  disponibles: number;
  apartadas: number;
  vendidas: number;
  /** Migración 050: unidades dadas en permuta. Cubeta propia, no suma a las demás. */
  aportadas: number;
  pct_vendido: number | null;
  m2_totales: number | null;
  /**
   * Agregada por la 013. Null cuando no hay m² capturados: el divisor lleva
   * `nullif`, justamente para que la banda diga "—" y no "el metro cuadrado
   * vale cero".
   */
  precio_m2_ponderado: number | null;
};

export type PylProyecto = {
  proyecto_id: string;
  /** Mismas reglas de nulidad que `ValorProyecto`: `v_pyl` cuelga de ella. */
  ingresos_totales: number | null;
  vendido: number | null;
  por_vender: number | null;
  cobrado: number;
  por_cobrar: number | null;
  /** Null = "no disponible para tu alcance" (`puede_ver_costos`), nunca cero. */
  egresos_totales: number | null;
  utilidad_neta: number | null;
  margen_pct: number | null;
};

/** `lectura.v_valor_proyecto` para varios proyectos. */
export async function valorDeProyectos(
  alcance: Alcance,
  proyectoIds: string[],
): Promise<ValorProyecto[]> {
  if (!proyectoIds.length) return [];

  const filas = await seleccionarDe(
    alcance,
    vValorProyectoInLectura,
    inArray(vValorProyectoInLectura.proyectoId, proyectoIds),
  );

  return filas.map((fila) => ({
    proyecto_id: exigirId(fila.proyectoId, "v_valor_proyecto.proyecto_id"),
    valor_total: numeroONull(fila.valorTotal),
    vendido: numeroONull(fila.vendido),
    por_vender: numeroONull(fila.porVender),
    cobrado: numero(fila.cobrado),
    por_cobrar: numeroONull(fila.porCobrar),
  }));
}

/** `lectura.v_valor_proyecto` para un solo proyecto, o `null` si no hay fila. */
export async function valorDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<ValorProyecto | null> {
  const [fila] = await valorDeProyectos(alcance, [proyectoId]);
  return fila ?? null;
}

/** `lectura.v_inventario` para varios proyectos. */
export async function inventarioDeProyectos(
  alcance: Alcance,
  proyectoIds: string[],
): Promise<InventarioProyecto[]> {
  if (!proyectoIds.length) return [];

  const filas = await seleccionarDe(
    alcance,
    vInventarioInLectura,
    inArray(vInventarioInLectura.proyectoId, proyectoIds),
  );

  return filas.map((fila) => ({
    proyecto_id: exigirId(fila.proyectoId, "v_inventario.proyecto_id"),
    unidades_venta: numero(fila.unidadesVenta),
    unidades_fisicas: numero(fila.unidadesFisicas),
    disponibles: numero(fila.disponibles),
    apartadas: numero(fila.apartadas),
    vendidas: numero(fila.vendidas),
    aportadas: numero(fila.aportadas),
    pct_vendido: numeroONull(fila.pctVendido),
    m2_totales: numeroONull(fila.m2Totales),
    precio_m2_ponderado: numeroONull(fila.precioM2Ponderado),
  }));
}

/** `lectura.v_inventario` para un solo proyecto, o `null` si no hay fila. */
export async function inventarioDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<InventarioProyecto | null> {
  const [fila] = await inventarioDeProyectos(alcance, [proyectoId]);
  return fila ?? null;
}

/**
 * `lectura.v_pyl` para un solo proyecto, con los nueve campos.
 *
 * `egresos_totales`, `utilidad_neta` y `margen_pct` llegan en `null` cuando
 * `canonico.puede_ver_costos()` lo decide así: es "no disponible para tu
 * alcance", no un cero.
 *
 * ⚠️ Esa función sigue viviendo dentro de la vista y sigue mirando `auth.uid()`.
 * Con la conexión de Drizzle no hay JWT, pero el rol `postgres` es miembro de
 * `service_role`, así que `canonico.es_conexion_de_sistema()` devuelve `true` y
 * la compuerta se abre. **Verificado el 10-ago-2026** (task 019, Decisión 4): si
 * eso dejara de cumplirse, estas tres columnas se irían a null en silencio y las
 * pantallas de costos pintarían "—" sin un solo error.
 */
export async function pylDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<PylProyecto | null> {
  const [fila] = await seleccionarDe(
    alcance,
    vPylInLectura,
    eq(vPylInLectura.proyectoId, proyectoId),
  );

  if (!fila) return null;

  return {
    proyecto_id: exigirId(fila.proyectoId, "v_pyl.proyecto_id"),
    ingresos_totales: numeroONull(fila.ingresosTotales),
    vendido: numeroONull(fila.vendido),
    por_vender: numeroONull(fila.porVender),
    cobrado: numero(fila.cobrado),
    por_cobrar: numeroONull(fila.porCobrar),
    egresos_totales: numeroONull(fila.egresosTotales),
    utilidad_neta: numeroONull(fila.utilidadNeta),
    margen_pct: numeroONull(fila.margenPct),
  };
}

/* ===========================================================================
 * Inventario y detalle de unidad — task 005
 *
 * Cinco funciones más, todas de lectura y ninguna con guarda de rol: se llaman
 * igual para `supervisor` y para `usuario`, y lo que acota qué devuelven es el
 * `Alcance`. Poner aquí un `if` por rol duplicaría una regla que ya vive en la
 * frontera, y las dos se desincronizarían el día que una cambie.
 * ===========================================================================
 */

/**
 * Los siete valores de `canonico.estatus_venta`. `cancelada` no aparece hoy.
 * `aportada` (migración 050, task 066) es la unidad dada en permuta: no está a
 * la venta, no es caja y no tiene nada por cobrar.
 */
export type EstatusVenta =
  | "disponible"
  | "apartada"
  | "vendida"
  | "escriturada"
  | "finiquitada"
  | "cancelada"
  | "aportada";

/** Los dos de `canonico.canal_venta`. El wireframe escribe "Directo": no existe. */
export type CanalVenta = "propia" | "broker";

export type UnidadDeVenta = {
  unidad_venta_id: string;
  proyecto_id: string;
  etiqueta: string;
  estatus: EstatusVenta;
  /** Nulable: 4 de 30 unidades no traen canal. */
  canal: CanalVenta | null;
  /** ISO `YYYY-MM-DD`. **0 de 30** al 7-ago-2026; capturable desde el detalle. */
  fecha_venta: string | null;
  /** ISO `YYYY-MM-DD`. **0 de 30** al 7-ago-2026; capturable desde el detalle. */
  fecha_escritura: string | null;
  /** PII real de compradores. Null en las 4 disponibles. */
  cliente: string | null;
  /** Nulable en la tabla (`004:111`). */
  precio_lista: number | null;
  /** Null si la unidad no tiene componentes con m² capturados. */
  m2_total: number | null;
  /** Null cuando `m2_total` es 0 o nulo: la vista lo deja sin calcular. */
  precio_m2: number | null;
  /** `> 1` marca las fusionadas: PB-03 y PB-04, PH-03 y PH-04. */
  unidades_fisicas: number;
  /** Nunca null: la vista aplica `coalesce` por unidad (`009:36`). */
  cobrado: number;
  /**
   * Null cuando `precio_lista` lo es. **Negativo es sobrepago**, no deuda: se
   * pinta neutro y con la palabra, nunca en rojo. Hay cinco al 7-ago-2026.
   */
  por_cobrar: number | null;
};

type FilaDeUnidad = {
  unidadVentaId: string | null;
  proyectoId: string | null;
  etiqueta: string | null;
  estatus: string | null;
  canal: string | null;
  fechaVenta: string | null;
  fechaEscritura: string | null;
  cliente: string | null;
  precioLista: string | null;
  m2Total: string | null;
  precioM2: string | null;
  unidadesFisicas: number | null;
  cobrado: string | null;
  porCobrar: string | null;
};

function aUnidadDeVenta(fila: FilaDeUnidad): UnidadDeVenta {
  return {
    unidad_venta_id: exigirId(fila.unidadVentaId, "v_unidades.unidad_venta_id"),
    proyecto_id: exigirId(fila.proyectoId, "v_unidades.proyecto_id"),
    etiqueta: exigirId(fila.etiqueta, "v_unidades.etiqueta"),
    estatus: fila.estatus as EstatusVenta,
    canal: (fila.canal as CanalVenta | null) ?? null,
    fecha_venta: fila.fechaVenta,
    fecha_escritura: fila.fechaEscritura,
    cliente: fila.cliente,
    precio_lista: numeroONull(fila.precioLista),
    m2_total: numeroONull(fila.m2Total),
    precio_m2: numeroONull(fila.precioM2),
    unidades_fisicas: numero(fila.unidadesFisicas),
    cobrado: numero(fila.cobrado),
    por_cobrar: numeroONull(fila.porCobrar),
  };
}

/**
 * `lectura.v_unidades` de un proyecto, ordenadas por etiqueta.
 *
 * El orden lo pone Postgres y no la aplicación: ordenar treinta cadenas en
 * memoria daría lo mismo hoy, pero el día que esto se pagine en servidor, un
 * orden que vive en el cliente ordena solo la página que ya bajó.
 */
export async function unidadesDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<UnidadDeVenta[]> {
  const filas = await seleccionarDe(
    alcance,
    vUnidadesInLectura,
    eq(vUnidadesInLectura.proyectoId, proyectoId),
  ).orderBy(asc(vUnidadesInLectura.etiqueta));

  return filas.map(aUnidadDeVenta);
}

/**
 * Una unidad de venta, o `null`.
 *
 * Filtra por proyecto **y** por unidad a propósito. El `Alcance` ya impide leer
 * lo que no se alcanza, pero un `supervisor` alcanza todos los proyectos de su
 * organización: sin el filtro de proyecto,
 * `/proyectos/A/inventario/<unidad-de-B>` renderizaría la unidad de B bajo el
 * encabezado de A. No es una fuga, es una pantalla que miente, y se corta
 * pidiendo las dos cosas.
 */
export async function unidadDeVenta(
  alcance: Alcance,
  proyectoId: string,
  unidadVentaId: string,
): Promise<UnidadDeVenta | null> {
  const [fila] = await seleccionarDe(
    alcance,
    vUnidadesInLectura,
    and(
      eq(vUnidadesInLectura.proyectoId, proyectoId),
      eq(vUnidadesInLectura.unidadVentaId, unidadVentaId),
    ),
  );

  return fila ? aUnidadDeVenta(fila) : null;
}

export type ComponenteDeUnidad = {
  unidad_venta_id: string;
  unidad_id: string;
  etiqueta: string;
  tipo: string;
  nivel: string | null;
  m2_interior: number | null;
  m2_exterior: number | null;
  /** Nunca null: la vista suma con `coalesce`. */
  m2_unidad: number;
  /** Totales de la unidad de venta, por función de ventana. */
  unidades_fisicas: number;
  m2_interior_total: number | null;
  m2_exterior_total: number | null;
  m2_total: number;
};

/**
 * `lectura.v_unidad_composicion`: una fila por unidad física.
 *
 * Los totales vienen repetidos en cada fila porque son funciones de ventana, y
 * están ahí **para que el componente no los sume**. Se leen de la primera fila.
 *
 * **Filtra por proyecto además de por unidad**, igual que `unidadDeVenta` y por
 * la misma razón. Hoy el detalle valida la unidad antes de llamar aquí, pero la
 * función no puede depender de que su llamador se acuerde: el siguiente que la
 * use —la galería del task 017, un enlace directo— heredaría el descuido.
 */
export async function composicionDeUnidad(
  alcance: Alcance,
  proyectoId: string,
  unidadVentaId: string,
): Promise<ComponenteDeUnidad[]> {
  const filas = await seleccionarDe(
    alcance,
    vUnidadComposicionInLectura,
    and(
      eq(vUnidadComposicionInLectura.proyectoId, proyectoId),
      eq(vUnidadComposicionInLectura.unidadVentaId, unidadVentaId),
    ),
  ).orderBy(asc(vUnidadComposicionInLectura.etiqueta));

  return filas.map((fila) => ({
    unidad_venta_id: exigirId(
      fila.unidadVentaId,
      "v_unidad_composicion.unidad_venta_id",
    ),
    unidad_id: exigirId(fila.unidadId, "v_unidad_composicion.unidad_id"),
    etiqueta: exigirId(fila.etiqueta, "v_unidad_composicion.etiqueta"),
    tipo: exigirId(fila.tipo, "v_unidad_composicion.tipo"),
    nivel: fila.nivel,
    m2_interior: numeroONull(fila.m2Interior),
    m2_exterior: numeroONull(fila.m2Exterior),
    m2_unidad: numero(fila.m2Unidad),
    unidades_fisicas: numero(fila.unidadesFisicas),
    m2_interior_total: numeroONull(fila.m2InteriorTotal),
    m2_exterior_total: numeroONull(fila.m2ExteriorTotal),
    m2_total: numero(fila.m2Total),
  }));
}

export type MesDeCobranza = {
  /** Primer día del mes, ISO `YYYY-MM-01`. */
  mes: string;
  /** Nunca null: la vista aplica `coalesce`. Hoy **siempre 0**: no hay plan. */
  programado: number;
  recibido: number;
  diferencia: number;
};

/**
 * `lectura.v_cobranza` de una unidad, mes a mes.
 *
 * `programado` y `diferencia` vienen en la consulta aunque la pantalla colapse
 * la tabla a Mes y Recibido: **la columna existe y vale cero porque no hay plan
 * de pagos cargado**, y eso es exactamente lo que el detalle explica con una
 * nota fija. Pedirlas para no mostrarlas no contradice la regla de "nada se
 * consulta para después esconderlo": lo que se esconde es una columna de ceros
 * redundante, no un dato que alguien no deba ver.
 *
 * **Filtra por proyecto además de por unidad**, por la misma razón que
 * `unidadDeVenta`.
 */
export async function cobranzaDeUnidad(
  alcance: Alcance,
  proyectoId: string,
  unidadVentaId: string,
): Promise<MesDeCobranza[]> {
  const filas = await seleccionarDe(
    alcance,
    vCobranzaInLectura,
    and(
      eq(vCobranzaInLectura.proyectoId, proyectoId),
      eq(vCobranzaInLectura.unidadVentaId, unidadVentaId),
    ),
  ).orderBy(asc(vCobranzaInLectura.mes));

  return filas.map((fila) => ({
    mes: exigirId(fila.mes, "v_cobranza.mes"),
    programado: numero(fila.programado),
    recibido: numero(fila.recibido),
    diferencia: numero(fila.diferencia),
  }));
}

export type PagoRastreado = {
  pago_id: string;
  /** Null en el pago de $1,000,000.00 que llegó sin unidad asignada. */
  unidad: string | null;
  fecha: string;
  concepto: string;
  monto: number;
  cliente: string | null;
  origen: string;
  /** Los cuatro de abajo son null si el pago no vino de un archivo. */
  nombre_archivo: string | null;
  hoja: string | null;
  fila: string | null;
  perfil_mapeo: string | null;
  perfil_version: number | null;
  business_key: string;
  /** 052: cómo se recibió (transferencia, efectivo…, o especie/permuta: no es caja). Null si no se capturó. */
  forma_pago: string | null;
};

/**
 * `lectura.v_trazabilidad_cobranza` de una unidad: de cada cobro, el archivo, la
 * hoja y el renglón.
 *
 * **Sin guarda de rol.** Los dos roles del producto ven el origen de cada pago
 * dentro de su alcance; eso es el punto de la pantalla.
 *
 * **Filtra por proyecto además de por unidad**, por la misma razón que
 * `unidadDeVenta`.
 */
export async function trazabilidadDeCobranzaDeUnidad(
  alcance: Alcance,
  proyectoId: string,
  unidadVentaId: string,
): Promise<PagoRastreado[]> {
  const filas = await seleccionarDe(
    alcance,
    vTrazabilidadCobranzaInLectura,
    and(
      eq(vTrazabilidadCobranzaInLectura.proyectoId, proyectoId),
      eq(vTrazabilidadCobranzaInLectura.unidadVentaId, unidadVentaId),
    ),
  ).orderBy(asc(vTrazabilidadCobranzaInLectura.fecha));

  return filas.map((fila) => ({
    pago_id: exigirId(fila.pagoId, "v_trazabilidad_cobranza.pago_id"),
    unidad: fila.unidad,
    fecha: exigirId(fila.fecha, "v_trazabilidad_cobranza.fecha"),
    concepto: exigirId(fila.concepto, "v_trazabilidad_cobranza.concepto"),
    monto: numero(fila.monto),
    cliente: fila.cliente,
    origen: exigirId(fila.origen, "v_trazabilidad_cobranza.origen"),
    nombre_archivo: fila.nombreArchivo,
    hoja: fila.hoja,
    fila: fila.fila,
    perfil_mapeo: fila.perfilMapeo,
    perfil_version: numeroONull(fila.perfilVersion),
    business_key: exigirId(
      fila.businessKey,
      "v_trazabilidad_cobranza.business_key",
    ),
    forma_pago: fila.formaPago,
  }));
}

/* ===========================================================================
 * Egresos y presupuesto — task 007
 *
 * Cuatro funciones más, todas de lectura. Igual que las de inventario: sin
 * guarda de rol, y sin una sola operación aritmética, porque `pct_del_total` lo
 * calcula la vista desde la 016.
 * ===========================================================================
 */

/** Los siete valores de `canonico.naturaleza_partida`. */
export type NaturalezaPartida =
  | "terreno"
  | "costo_duro"
  | "costo_blando"
  | "comercializacion"
  | "financiamiento"
  | "operacion"
  | "otro";

export type PartidaDeEgreso = {
  proyecto_id: string;
  partida_id: string;
  codigo: string;
  /** Nombre del catálogo del cliente. **Nunca se compara contra un literal.** */
  partida: string;
  naturaleza: NaturalezaPartida;
  /** `count(*)`: nunca null. */
  movimientos: number;
  /** `sum(monto)` sobre un grupo que existe: nunca null. */
  erogado: number;
  /**
   * Agregada por la 016. Null solo si el proyecto entero suma cero —el divisor
   * lleva `nullif`—, que es "no hay proporción que calcular", no un cero.
   */
  pct_del_total: number | null;
};

/**
 * `lectura.v_egresos_por_partida`, de mayor a menor erogado.
 *
 * El orden lo pone Postgres. Es el mismo criterio que el inventario: ordenar en
 * memoria daría igual con once filas, pero el orden que vive en el cliente solo
 * ordena lo que ya bajó.
 */
export async function egresosPorPartida(
  alcance: Alcance,
  proyectoId: string,
): Promise<PartidaDeEgreso[]> {
  const filas = await seleccionarDe(
    alcance,
    vEgresosPorPartidaInLectura,
    eq(vEgresosPorPartidaInLectura.proyectoId, proyectoId),
  ).orderBy(desc(vEgresosPorPartidaInLectura.erogado));

  return filas.map((fila) => ({
    proyecto_id: exigirId(fila.proyectoId, "v_egresos_por_partida.proyecto_id"),
    partida_id: exigirId(fila.partidaId, "v_egresos_por_partida.partida_id"),
    codigo: exigirId(fila.codigo, "v_egresos_por_partida.codigo"),
    partida: exigirId(fila.partida, "v_egresos_por_partida.partida"),
    naturaleza: fila.naturaleza as NaturalezaPartida,
    movimientos: numero(fila.movimientos),
    erogado: numero(fila.erogado),
    pct_del_total: numeroONull(fila.pctDelTotal),
  }));
}

/**
 * Qué proyectos tienen al menos un renglón de egresos — sin importar si
 * tienen inventario. `v_valor_proyecto`/`v_pyl`/`v_inventario` cuelgan de
 * `v_unidades` (ver la nota de `TarjetaProyectoVacia`) y no producen fila sin
 * una sola unidad de venta cargada, aunque el proyecto sí tenga gastos y
 * pagos reales. San Jerónimo es el caso real: 195 gastos y 1,630 pagos
 * reconciliando al centavo, cero unidades — task 013 Fase 5, 2-sep-2026.
 * Sin esta distinción, la pantalla le dice "sube el Excel de gastos" a un
 * proyecto que ya lo tiene.
 */
export async function proyectosConEgresos(
  alcance: Alcance,
  proyectoIds: string[],
): Promise<Set<string>> {
  if (!proyectoIds.length) return new Set();

  const filas = await seleccionarDe(
    alcance,
    vEgresosPorPartidaInLectura,
    inArray(vEgresosPorPartidaInLectura.proyectoId, proyectoIds),
  );

  return new Set(
    filas.map((fila) =>
      exigirId(fila.proyectoId, "v_egresos_por_partida.proyecto_id"),
    ),
  );
}

export type CajaDeCuenta = {
  proyecto_id: string;
  cuenta_id: string;
  cuenta: string;
  tipo: "bancaria" | "efectivo" | "fideicomiso" | "terceros";
  banco: string | null;
  moneda: string;
  ingresos: number;
  egresos: number;
  /** Aportaciones − distribuciones − retornos con esta cuenta (migración 044). */
  capital: number;
  /** ingresos − egresos + capital: el saldo del banco. */
  saldo: number;
};

/**
 * `lectura.v_caja_por_cuenta` (task 025, migración 028; capital desde la 044,
 * task 054): ingresos, egresos, capital y saldo por cuenta, dentro de un
 * proyecto. El saldo incluye el capital con cuenta: es el saldo del banco.
 */

export type MovimientoDeFlujo = {
  proyecto_id: string;
  mes: string;
  concepto: string;
  monto: number;
};

/**
 * `lectura.v_flujo_mensual`: cobranza, egresos, capital, traspasos y
 * préstamos, cada uno ya sumado por Postgres por mes y concepto — a
 * diferencia de `v_egresos_por_partida`, aquí **sí** cuentan los movimientos
 * de capital, porque afectan caja aunque no afecten resultado.
 *
 * Devuelve un renglón por `(mes, concepto)`, no pivoteado: quien pinte la
 * pantalla agrupa por mes para mostrar columnas, pero no suma nada que
 * Postgres no haya sumado ya — agrupar filas en un mapa no es la aritmética
 * que la regla 2 prohíbe.
 */
export async function flujoMensual(
  alcance: Alcance,
  proyectoId: string,
): Promise<MovimientoDeFlujo[]> {
  const filas = await seleccionarDe(
    alcance,
    vFlujoMensualInLectura,
    eq(vFlujoMensualInLectura.proyectoId, proyectoId),
  ).orderBy(desc(vFlujoMensualInLectura.mes));

  return filas.map((fila) => ({
    proyecto_id: exigirId(fila.proyectoId, "v_flujo_mensual.proyecto_id"),
    mes: exigirId(fila.mes, "v_flujo_mensual.mes"),
    concepto: exigirId(fila.concepto, "v_flujo_mensual.concepto"),
    monto: numero(fila.monto),
  }));
}

/**
 * El renglón "Total" de Flujo (task 055): un total por concepto en todo el
 * horizonte. Una llamada a `agregarEn()` por concepto presente —son siete como
 * máximo— para que la suma la haga Postgres y no la tabla (regla 2; el
 * comentario de `TablaFlujo` ya lo exigía).
 */
export async function totalesDeFlujo(
  alcance: Alcance,
  proyectoId: string,
  conceptos: readonly string[],
): Promise<Map<string, number | null>> {
  const totales = await Promise.all(
    conceptos.map(async (concepto) => {
      const { total } = await agregarEn(
        alcance,
        vFlujoMensualInLectura,
        { total: vFlujoMensualInLectura.monto },
        eq(vFlujoMensualInLectura.proyectoId, proyectoId),
        eq(vFlujoMensualInLectura.concepto, concepto),
      );
      return [concepto, total] as const;
    }),
  );
  return new Map(totales);
}

export type LicenciaConAlerta = {
  proyecto_id: string;
  licencia_id: string;
  nombre: string;
  dependencia: string | null;
  estatus: string;
  fecha_vencimiento: string | null;
  dias_restantes: number | null;
  responsable: string | null;
  alerta: "vencida" | "por_vencer" | "vigente" | "sin_fecha";
  /** Task 060 (migración 046): el PDF de la licencia, si se subió. */
  documento_id: string | null;
  documento_nombre: string | null;
};

/**
 * `lectura.v_licencias_alerta`, para uno o varios proyectos a la vez —mismo
 * idioma plural que `valorDeProyectos`/`inventarioDeProyectos`, para que el
 * portafolio pueda pedir el riesgo de licencias de todos sus proyectos en una
 * sola consulta y `/licencias` la reuse con un arreglo de un solo id.
 *
 * `alerta` y `dias_restantes` **no se calculan aquí**: la vista los deriva
 * contra `current_date` en el propio Postgres (regla 2), así que "vencida"
 * hoy puede volverse "vigente" mañana sin que una sola línea de este archivo
 * cambie. La licencia con `estatus = 'no_aplica'` no aparece —la vista ya la
 * excluye—, así que esta lista nunca incluye lo que el proyecto marcó como
 * irrelevante.
 */
export async function licenciasDeProyectos(
  alcance: Alcance,
  proyectoIds: string[],
): Promise<LicenciaConAlerta[]> {
  if (!proyectoIds.length) return [];

  const filas = await seleccionarDe(
    alcance,
    vLicenciasAlertaInLectura,
    inArray(vLicenciasAlertaInLectura.proyectoId, proyectoIds),
  ).orderBy(asc(vLicenciasAlertaInLectura.diasRestantes));

  return filas.map((fila) => ({
    proyecto_id: exigirId(fila.proyectoId, "v_licencias_alerta.proyecto_id"),
    licencia_id: exigirId(
      fila.licenciaId,
      "v_licencias_alerta.licencia_id",
    ),
    nombre: exigirId(fila.nombre, "v_licencias_alerta.nombre"),
    dependencia: fila.dependencia,
    estatus: exigirId(fila.estatus, "v_licencias_alerta.estatus"),
    fecha_vencimiento: fila.fechaVencimiento,
    dias_restantes: fila.diasRestantes,
    responsable: fila.responsable,
    alerta: exigirId(
      fila.alerta,
      "v_licencias_alerta.alerta",
    ) as LicenciaConAlerta["alerta"],
    documento_id: fila.documentoId,
    documento_nombre: fila.documentoNombre,
  }));
}

export async function cajaPorCuenta(
  alcance: Alcance,
  proyectoId: string,
): Promise<CajaDeCuenta[]> {
  const filas = await seleccionarDe(
    alcance,
    vCajaPorCuentaInLectura,
    eq(vCajaPorCuentaInLectura.proyectoId, proyectoId),
  ).orderBy(desc(vCajaPorCuentaInLectura.saldo));

  return filas.map((fila) => ({
    proyecto_id: exigirId(fila.proyectoId, "v_caja_por_cuenta.proyecto_id"),
    cuenta_id: exigirId(fila.cuentaId, "v_caja_por_cuenta.cuenta_id"),
    cuenta: exigirId(fila.cuenta, "v_caja_por_cuenta.cuenta"),
    tipo: fila.tipo as CajaDeCuenta["tipo"],
    banco: fila.banco,
    moneda: exigirId(fila.moneda, "v_caja_por_cuenta.moneda"),
    ingresos: numero(fila.ingresos),
    egresos: numero(fila.egresos),
    capital: numero(fila.capital),
    saldo: numero(fila.saldo),
  }));
}

export type TotalesDeCaja = {
  ingresos: number | null;
  egresos: number | null;
  capital: number | null;
  saldo: number | null;
};

/**
 * El renglón "Total" de Tesorería (task 055): todas las cuentas del proyecto
 * sumadas **en Postgres** por `agregarEn()`, no con un `reduce` en el
 * componente (regla 2).
 */
export async function totalesDeCaja(
  alcance: Alcance,
  proyectoId: string,
): Promise<TotalesDeCaja> {
  const { ingresos, egresos, capital, saldo } = await agregarEn(
    alcance,
    vCajaPorCuentaInLectura,
    {
      ingresos: vCajaPorCuentaInLectura.ingresos,
      egresos: vCajaPorCuentaInLectura.egresos,
      capital: vCajaPorCuentaInLectura.capital,
      saldo: vCajaPorCuentaInLectura.saldo,
    },
    eq(vCajaPorCuentaInLectura.proyectoId, proyectoId),
  );
  return { ingresos, egresos, capital, saldo };
}

export type CapitalDeSocio = {
  proyecto_id: string;
  tercero_id: string;
  socio: string;
  capital_comprometido: number;
  /** Null si el compromiso no trae participación capturada. */
  participacion_pct: number | null;
  /** Null si el compromiso no trae hurdle capturado. */
  hurdle_anual_pct: number | null;
  aportado: number;
  distribuido: number;
  /** Null = sin aportación registrada todavía — "no aplica", nunca 0. */
  moic: number | null;
};

/**
 * `lectura.v_capital` (migración 009): el cap table de un proyecto — socio,
 * comprometido, participación, hurdle, aportado, distribuido y MOIC. El MOIC
 * se calcula en la vista, nunca en TypeScript (regla 2) — aquí solo se
 * convierte el `numeric` que ya llegó calculado.
 */
export async function capitalDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<CapitalDeSocio[]> {
  const filas = await seleccionarDe(
    alcance,
    vCapitalInLectura,
    eq(vCapitalInLectura.proyectoId, proyectoId),
  ).orderBy(desc(vCapitalInLectura.capitalComprometido));

  return filas.map((fila) => ({
    proyecto_id: exigirId(fila.proyectoId, "v_capital.proyecto_id"),
    tercero_id: exigirId(fila.terceroId, "v_capital.tercero_id"),
    socio: exigirId(fila.socio, "v_capital.socio"),
    capital_comprometido: numero(fila.capitalComprometido),
    participacion_pct: numeroONull(fila.participacionPct),
    hurdle_anual_pct: numeroONull(fila.hurdleAnualPct),
    aportado: numero(fila.aportado),
    distribuido: numero(fila.distribuido),
    moic: numeroONull(fila.moic),
  }));
}

export type PartidaContraPresupuesto = {
  partida_id: string;
  partida: string;
  /** Null = "no disponible para tu alcance" (`puede_ver_costos`), nunca cero. */
  presupuestado: number | null;
  erogado: number | null;
  variacion: number | null;
  /** Null cuando `presupuestado` es cero: no hay porcentaje que ejercer. */
  pct_ejercido: number | null;
};

/** `lectura.v_real_vs_presupuesto` de un proyecto. */
export async function realVsPresupuesto(
  alcance: Alcance,
  proyectoId: string,
): Promise<PartidaContraPresupuesto[]> {
  const filas = await seleccionarDe(
    alcance,
    vRealVsPresupuestoInLectura,
    eq(vRealVsPresupuestoInLectura.proyectoId, proyectoId),
  );

  return filas.map((fila) => ({
    partida_id: exigirId(fila.partidaId, "v_real_vs_presupuesto.partida_id"),
    partida: exigirId(fila.partida, "v_real_vs_presupuesto.partida"),
    presupuestado: numeroONull(fila.presupuestado),
    erogado: numeroONull(fila.erogado),
    variacion: numeroONull(fila.variacion),
    pct_ejercido: numeroONull(fila.pctEjercido),
  }));
}

/*
 * `hayPresupuestoBaseline()` vivía aquí y **se retiró el 10-ago-2026**, en el
 * code review del task 007. Consultaba la existencia de baseline con una
 * segunda petición a PostgREST, o sea una segunda transacción y un segundo
 * instante. Si el baseline se borraba entre esa consulta y la de las filas, la
 * pantalla creía que sí había y pintaba once partidas con 100 % de sobregiro:
 * justo la cifra falsa que el banner existe para impedir.
 *
 * Ahora la pregunta se responde sobre las filas ya traídas, en `lib/egresos.ts`.
 *
 * Nota del task 019: con Drizzle **sí** se podrían envolver dos consultas en una
 * transacción y leerlas del mismo instante, cosa que PostgREST no permitía. No
 * es razón para deshacer esto —la respuesta sobre las filas traídas sigue siendo
 * más simple que una transacción— pero la herramienta ya existe para los casos
 * donde no haya alternativa.
 */

export type MovimientoDeGasto = {
  gasto_id: string;
  fecha: string;
  concepto: string;
  monto: number;
  /**
   * A quién se le pagó. Null cuando el gasto no lo trae —22 de 455 al
   * 10-ago-2026—. **Desde la 016 ya no es null por permisos**: la política
   * `terceros_lectura` ganó la rama de proveedores, así que quien alcanza el
   * gasto alcanza a su beneficiario.
   */
  beneficiario: string | null;
  origen: string;
  nombre_archivo: string | null;
  hoja: string | null;
  fila: string | null;
  business_key: string;
};

/**
 * Los movimientos de una partida, del más reciente al más antiguo.
 *
 * Filtra por `partida_id` y no por nombre: el catálogo lo construye el ETL desde
 * el Excel del cliente, así que **ningún nombre de partida se escribe nunca en
 * el código**. Un `where partida = 'Obra'` revienta con el cliente dos.
 *
 * Filtra también por proyecto, por la misma razón que las consultas de unidad.
 */
export async function movimientosDePartida(
  alcance: Alcance,
  proyectoId: string,
  partidaId: string,
): Promise<MovimientoDeGasto[]> {
  const filas = await seleccionarDe(
    alcance,
    vTrazabilidadGastosInLectura,
    and(
      eq(vTrazabilidadGastosInLectura.proyectoId, proyectoId),
      eq(vTrazabilidadGastosInLectura.partidaId, partidaId),
    ),
  ).orderBy(desc(vTrazabilidadGastosInLectura.fecha));

  return filas.map((fila) => ({
    gasto_id: exigirId(fila.gastoId, "v_trazabilidad_gastos.gasto_id"),
    fecha: exigirId(fila.fecha, "v_trazabilidad_gastos.fecha"),
    concepto: exigirId(fila.concepto, "v_trazabilidad_gastos.concepto"),
    monto: numero(fila.monto),
    beneficiario: fila.beneficiario,
    origen: exigirId(fila.origen, "v_trazabilidad_gastos.origen"),
    nombre_archivo: fila.nombreArchivo,
    hoja: fila.hoja,
    fila: fila.fila,
    business_key: exigirId(
      fila.businessKey,
      "v_trazabilidad_gastos.business_key",
    ),
  }));
}

/**
 * Cuántos movimientos de gasto tiene el proyecto.
 *
 * **Cuenta Postgres.** La alternativa era sumar los `movimientos` de las once
 * partidas en el componente, que se vería idéntico hoy y divergiría el día que
 * una partida quedara fuera de la vista. Es el `reduce()` distraído que el §14
 * del task 007 marca como el riesgo más probable de esa página.
 *
 * Con PostgREST esto era un `head: true` con `count: "exact"`, que traía la
 * cuenta en una cabecera. `contarEn()` hace lo mismo con `count(*)` y, de paso,
 * pasa por la frontera de alcance como cualquier otra consulta.
 */
export async function totalMovimientos(
  alcance: Alcance,
  proyectoId: string,
): Promise<number> {
  return contarEn(
    alcance,
    vTrazabilidadGastosInLectura,
    eq(vTrazabilidadGastosInLectura.proyectoId, proyectoId),
  );
}

/**
 * Un movimiento de la página de trazabilidad — task 008.
 *
 * Es `MovimientoDeGasto` más lo que el bloque de origen necesita para responder
 * la pregunta entera: la partida a la que pertenece y el perfil de mapeo con su
 * versión. El §4 del task lo enuncia como criterio de aceptación —*origen
 * `excel` · `Ahuehuetes AI.xlsx` · hoja `BD_Egresos` · fila `2` · perfil
 * `riberalta_consolidado_proyecto` v1 · `business_key egresos:1`*— y sin el
 * perfil y su versión esa frase no se puede escribir.
 */
export type MovimientoTrazable = MovimientoDeGasto & {
  partida_id: string;
  partida: string;
  perfil_mapeo: string | null;
  perfil_version: number | null;
};

/**
 * 🚨 El `where` de la trazabilidad, **en un solo lugar**.
 *
 * Lo usan la consulta que trae los renglones y la que produce el encabezado. Si
 * cada una escribiera el suyo, el día que uno cambie el encabezado diría "46
 * movimientos · $2,548,271.18" sobre una tabla que muestra otra cosa — y esa
 * discrepancia no revienta: se lee, y se cree.
 *
 * Es el mismo bug de la pantalla y su CSV, que este proyecto ya cometió dos
 * veces, en su versión más cara: aquí las dos mitades están en la misma
 * pantalla.
 *
 * Ninguna de estas condiciones es la frontera. La frontera la pone
 * `seleccionarDe()`/`agregarEn()` por dentro, a partir del `Alcance`, y esto se
 * le suma con `and`.
 */
function condicionesDeTrazabilidad(
  proyectoId: string,
  filtros: FiltrosTrazabilidad,
): (SQL | undefined)[] {
  return [
    eq(vTrazabilidadGastosInLectura.proyectoId, proyectoId),
    filtros.partidaId
      ? eq(vTrazabilidadGastosInLectura.partidaId, filtros.partidaId)
      : undefined,
    filtros.desde
      ? gte(vTrazabilidadGastosInLectura.fecha, filtros.desde)
      : undefined,
    filtros.hasta
      ? lte(vTrazabilidadGastosInLectura.fecha, filtros.hasta)
      : undefined,
    // La búsqueda va contra concepto y contra beneficiario, y **en SQL**: con
    // paginación de servidor no hay arreglo que filtrar, solo 50 renglones que
    // no son el universo. Filtrar aquí en TypeScript daría una búsqueda que
    // encuentra cosas distintas según la página en la que estés.
    //
    // ⚠️ `ilike` ignora mayúsculas pero **no acentos**: buscar "comercializacion"
    // no encuentra "Comercialización". Se acepta a sabiendas —quitarlo pide la
    // extensión `unaccent` y una migración, y este task se aprobó sin ninguna—
    // y queda anotado para cuando estorbe.
    filtros.busqueda
      ? or(
          ilike(vTrazabilidadGastosInLectura.concepto, `%${filtros.busqueda}%`),
          ilike(
            vTrazabilidadGastosInLectura.beneficiario,
            `%${filtros.busqueda}%`,
          ),
        )
      : undefined,
  ];
}

/**
 * Una página de movimientos, del más reciente al más antiguo.
 *
 * El orden es por fecha y **no por fila del archivo**: `hoja` y `fila` salen de
 * `fuente_ref ->> …`, así que son `text`, y ordenar por ellas pondría la fila 10
 * antes que la 9. Se ordena por `gasto_id` como desempate para que la
 * paginación sea estable: sin un desempate determinista, dos gastos de la misma
 * fecha pueden cambiar de orden entre página y página y uno se repite mientras
 * otro desaparece.
 */
export async function trazabilidadDeGastos(
  alcance: Alcance,
  proyectoId: string,
  filtros: FiltrosTrazabilidad,
  salto: number,
  /**
   * Cuántos traer. Por omisión, una página.
   *
   * La exportación a CSV pasa el suyo porque tiene que llevarse **el conjunto
   * filtrado entero y no la página que se está viendo** — un archivo con 50 de
   * 455 renglones, sin decirlo, es exactamente la clase de verdad a medias que
   * este proyecto persigue.
   */
  limite: number = POR_PAGINA,
): Promise<MovimientoTrazable[]> {
  const filas = await seleccionarDe(
    alcance,
    vTrazabilidadGastosInLectura,
    ...condicionesDeTrazabilidad(proyectoId, filtros),
  )
    .orderBy(
      desc(vTrazabilidadGastosInLectura.fecha),
      asc(vTrazabilidadGastosInLectura.gastoId),
    )
    .limit(limite)
    .offset(salto);

  return filas.map((fila) => ({
    gasto_id: exigirId(fila.gastoId, "v_trazabilidad_gastos.gasto_id"),
    fecha: exigirId(fila.fecha, "v_trazabilidad_gastos.fecha"),
    concepto: exigirId(fila.concepto, "v_trazabilidad_gastos.concepto"),
    monto: numero(fila.monto),
    beneficiario: fila.beneficiario,
    origen: exigirId(fila.origen, "v_trazabilidad_gastos.origen"),
    nombre_archivo: fila.nombreArchivo,
    hoja: fila.hoja,
    fila: fila.fila,
    business_key: exigirId(
      fila.businessKey,
      "v_trazabilidad_gastos.business_key",
    ),
    partida_id: exigirId(fila.partidaId, "v_trazabilidad_gastos.partida_id"),
    partida: exigirId(fila.partida, "v_trazabilidad_gastos.partida"),
    perfil_mapeo: fila.perfilMapeo,
    perfil_version: fila.perfilVersion,
  }));
}

/**
 * El encabezado: cuántos movimientos y cuánto suman, **con los filtros puestos**.
 *
 * Las dos cifras salen de una sola consulta por `agregarEn()`, la sexta puerta.
 * No es una optimización: `contarEn()` más una suma aparte son dos instantes, y
 * un encabezado que diga "455 movimientos" junto a la suma de 454 es una mentira
 * barata de producir y difícil de notar.
 *
 * `total` puede ser `null` —`sum()` sobre cero filas es NULL en Postgres, no
 * cero— y quien pinte decide, con `movimientos` en la mano, si eso es `$0.00` o
 * un guion. Aquí no se decide: convertirlo en cero sería inventar una
 * afirmación financiera.
 */
export async function resumenDeTrazabilidad(
  alcance: Alcance,
  proyectoId: string,
  filtros: FiltrosTrazabilidad,
): Promise<{ movimientos: number; total: number | null }> {
  const resumen = await agregarEn(
    alcance,
    vTrazabilidadGastosInLectura,
    { total: vTrazabilidadGastosInLectura.monto },
    ...condicionesDeTrazabilidad(proyectoId, filtros),
  );

  return { movimientos: resumen.filas, total: resumen.total };
}

/**
 * En qué página cae un movimiento, con los filtros puestos. `null` si no está
 * en el conjunto —o si no existe, o si está fuera del alcance—.
 *
 * ---------------------------------------------------------------------------
 * Para qué
 * ---------------------------------------------------------------------------
 * El botón `[trazar]` de egresos liga a `?gasto=<id>`, y con 455 movimientos en
 * diez páginas ese gasto casi nunca está en la primera. Sin esto, el botón
 * llega a la pantalla y no abre nada — que es lo que hacía hasta hoy.
 *
 * ---------------------------------------------------------------------------
 * Por qué son dos consultas y no un `row_number()`
 * ---------------------------------------------------------------------------
 * Una función de ventana lo resolvería en una, pero pediría SQL crudo, y el SQL
 * crudo **no pasa por las puertas de `lib/db/alcance.ts`**: habría que escribir
 * el `where` de la frontera a mano, justo en la consulta que traduce un id de la
 * URL a una posición. Dos viajes acotados valen más que una consulta lista que
 * se salta la frontera, y solo ocurren cuando el parámetro viene.
 *
 * ⚠️ El criterio de "antes que" **tiene que ser el mismo `order by` de la
 * tabla** —`fecha desc, gasto_id asc`—. Si uno de los dos cambia sin el otro, el
 * botón aterriza en la página de al lado y el renglón que se prometió no está.
 */
export async function paginaDelGasto(
  alcance: Alcance,
  proyectoId: string,
  filtros: FiltrosTrazabilidad,
  gastoId: string,
): Promise<number | null> {
  const condiciones = condicionesDeTrazabilidad(proyectoId, filtros);

  const [gasto] = await seleccionarDe(
    alcance,
    vTrazabilidadGastosInLectura,
    ...condiciones,
    eq(vTrazabilidadGastosInLectura.gastoId, gastoId),
  ).limit(1);

  // No está: o no existe, o no lo alcanza, o los filtros lo dejan fuera. Las
  // tres se contestan igual —no se abre nada— y ninguna merece un error: pedir
  // un movimiento que no está en la vista es un caso de uso, no una falla.
  if (!gasto?.fecha) return null;

  const antes = await contarEn(
    alcance,
    vTrazabilidadGastosInLectura,
    ...condiciones,
    or(
      gt(vTrazabilidadGastosInLectura.fecha, gasto.fecha),
      and(
        eq(vTrazabilidadGastosInLectura.fecha, gasto.fecha),
        lt(vTrazabilidadGastosInLectura.gastoId, gastoId),
      ),
    ),
  );

  return Math.floor(antes / POR_PAGINA) + 1;
}

/**
 * Un mes de cobranza — task 006.
 *
 * `pagos` y `pagos_sin_unidad` son conteos: nunca null. Lo demás sale de
 * `coalesce(...)` en la vista, así que tampoco — y eso es deliberado: aquí un
 * cero **es** un cero, no una ausencia. La ausencia sería que no exista el
 * renglón del mes.
 */
export type MesDeCobranzaDelProyecto = {
  mes: string;
  pagos: number;
  pagos_sin_unidad: number;
  programado: number;
  recibido: number;
  recibido_sin_unidad: number;
  diferencia: number;
};

/**
 * La cobranza mes a mes, del más reciente al más antiguo.
 *
 * Agrupa SQL y no la aplicación: sumar los 205 renglones de `v_cobranza` en el
 * componente es el `reduce()` que la regla 2 prohíbe, y `agregarEn()` cuenta y
 * suma pero no agrupa. Por eso existe `lectura.v_cobranza_mensual` (migración
 * 019).
 */
export async function cobranzaMensual(
  alcance: Alcance,
  proyectoId: string,
): Promise<MesDeCobranzaDelProyecto[]> {
  const filas = await seleccionarDe(
    alcance,
    vCobranzaMensualInLectura,
    eq(vCobranzaMensualInLectura.proyectoId, proyectoId),
  ).orderBy(desc(vCobranzaMensualInLectura.mes));

  return filas.map((fila) => ({
    mes: exigirId(fila.mes, "v_cobranza_mensual.mes"),
    pagos: numero(fila.pagos),
    pagos_sin_unidad: numero(fila.pagosSinUnidad),
    programado: numero(fila.programado),
    recibido: numero(fila.recibido),
    recibido_sin_unidad: numero(fila.recibidoSinUnidad),
    diferencia: numero(fila.diferencia),
  }));
}

/**
 * El avance de cobro de una unidad — task 006.
 *
 * `avance_pct` es `number | null` y no `number`: sin precio de lista no hay
 * proporción que calcular. Pintar un 0 % ahí afirmaría que no se ha cobrado
 * nada, cuando lo que pasa es que no se sabe.
 *
 * Y **puede pasar de 100**. Cinco unidades tienen `por_cobrar` negativo —P1-05
 * al 191.10 %—: eso es sobrepago, no deuda, y truncarlo lo escondería.
 */
export type UnidadDeCobranza = {
  unidad_venta_id: string;
  etiqueta: string;
  /**
   * ⚠️ El tipo fuerte y no `string`, que es como estaba. El code review lo
   * señaló: con `string`, el hueco de `cancelada` en `conVentaRegistrada()` era
   * invisible para el compilador. Con el enum de seis valores, cualquier
   * exhaustividad futura lo obliga a considerarlos todos.
   */
  estatus: EstatusVenta;
  cliente: string | null;
  precio_lista: number | null;
  cobrado: number;
  por_cobrar: number | null;
  unidades_fisicas: number;
  avance_pct: number | null;
  /**
   * Task 057 (migración 045). Los tres son `null` cuando la unidad **no tiene
   * plan de pagos vigente** — "no se sabe", no "no debía nada". Con plan pero
   * nada vencido todavía, `debia_a_hoy` es 0.
   */
  pactado_total: number | null;
  /** Σ pactado con fecha ≤ `current_date` del servidor. */
  debia_a_hoy: number | null;
  /** `cobrado − debia_a_hoy`: negativo = atraso, positivo = adelanto. */
  diferencia: number | null;
  /** Hay un PDF con categoría `documento` en el expediente de la unidad. */
  tiene_contrato: boolean;
  /**
   * Migración 050. Lo recibido en especie o permuta (no es caja): `cobrado` es
   * solo caja, y `avance_pct`, `diferencia` y `por_cobrar` ya lo cuentan.
   * `cobrado + cobrado_especie + por_cobrar = precio_lista`.
   */
  cobrado_especie: number;
};

/**
 * El avance por unidad, ordenado por etiqueta.
 *
 * ⚠️ **No filtra por estatus, y quien llama tiene que hacerlo.** La pantalla
 * muestra solo las que tienen venta registrada: en una unidad disponible el "por
 * cobrar" es el precio de lista completo y ahí se leería como deuda. Se deja
 * fuera de la consulta a propósito —es una regla de presentación, no de datos— y
 * vive en `lib/cobranza.ts`, compartida con el CSV.
 */
export async function cobranzaPorUnidad(
  alcance: Alcance,
  proyectoId: string,
): Promise<UnidadDeCobranza[]> {
  const filas = await seleccionarDe(
    alcance,
    vCobranzaUnidadInLectura,
    eq(vCobranzaUnidadInLectura.proyectoId, proyectoId),
  ).orderBy(asc(vCobranzaUnidadInLectura.etiqueta));

  return filas.map((fila) => ({
    unidad_venta_id: exigirId(
      fila.unidadVentaId,
      "v_cobranza_unidad.unidad_venta_id",
    ),
    etiqueta: exigirId(fila.etiqueta, "v_cobranza_unidad.etiqueta"),
    estatus: exigirId(fila.estatus, "v_cobranza_unidad.estatus") as EstatusVenta,
    cliente: fila.cliente,
    precio_lista: numeroONull(fila.precioLista),
    cobrado: numero(fila.cobrado),
    por_cobrar: numeroONull(fila.porCobrar),
    unidades_fisicas: numero(fila.unidadesFisicas),
    avance_pct: numeroONull(fila.avancePct),
    pactado_total: numeroONull(fila.pactadoTotal),
    debia_a_hoy: numeroONull(fila.debiaAHoy),
    diferencia: numeroONull(fila.diferencia),
    tiene_contrato: fila.tieneContrato === true,
    cobrado_especie: numero(fila.cobradoEspecie),
  }));
}

/* ===========================================================================
 * Estado de cuenta de una unidad — task 057, migración 045
 * ===========================================================================
 */

export type EstadoDeRenglon = "cubierto" | "parcial" | "pendiente";

/**
 * Un pago pactado con lo cobrado ya aplicado encima, en orden de fecha y como
 * bolsa (FIFO). Lo calcula `lectura.v_estado_cuenta_unidad`; aquí no se suma
 * ni se aplica nada.
 */
export type RenglonDeEstadoDeCuenta = {
  plan_pago_id: string;
  numero_pago: number | null;
  concepto: string;
  monto: number;
  /** ISO `YYYY-MM-DD`. */
  fecha_programada: string;
  /** `fecha_programada <= current_date` del servidor. */
  vencido: boolean;
  cubierto: number;
  pendiente: number;
  estado: EstadoDeRenglon;
};

/**
 * `lectura.v_estado_cuenta_unidad` de una unidad, en el orden en que se
 * aplica lo cobrado (fecha, número de pago).
 *
 * Devuelve vacío cuando la unidad no tiene plan vigente; la pantalla lo
 * distingue de "todo pendiente" porque `cobranzaPorUnidad().debia_a_hoy` es
 * null en ese caso.
 *
 * **Filtra por proyecto además de por unidad**, por la misma razón que
 * `unidadDeVenta`.
 */
export async function estadoDeCuentaDeUnidad(
  alcance: Alcance,
  proyectoId: string,
  unidadVentaId: string,
): Promise<RenglonDeEstadoDeCuenta[]> {
  const filas = await seleccionarDe(
    alcance,
    vEstadoCuentaUnidadInLectura,
    and(
      eq(vEstadoCuentaUnidadInLectura.proyectoId, proyectoId),
      eq(vEstadoCuentaUnidadInLectura.unidadVentaId, unidadVentaId),
    ),
  ).orderBy(
    asc(vEstadoCuentaUnidadInLectura.fechaProgramada),
    asc(vEstadoCuentaUnidadInLectura.numeroPago),
  );

  return filas.map((fila) => ({
    plan_pago_id: exigirId(fila.planPagoId, "v_estado_cuenta_unidad.plan_pago_id"),
    numero_pago: fila.numeroPago,
    concepto: exigirId(fila.concepto, "v_estado_cuenta_unidad.concepto"),
    monto: numero(fila.monto),
    fecha_programada: exigirId(fila.fechaProgramada, "v_estado_cuenta_unidad.fecha_programada"),
    vencido: fila.vencido === true,
    cubierto: numero(fila.cubierto),
    pendiente: numero(fila.pendiente),
    estado: exigirId(fila.estado, "v_estado_cuenta_unidad.estado") as EstadoDeRenglon,
  }));
}

/* ===========================================================================
 * Resumen del proyecto estilo "Rancho Las Águilas" — task 033, migración 034
 * ===========================================================================
 */

export type ResumenProyecto = {
  proyecto_id: string;
  /** `sum(precio_lista)` de vendida/escriturada/finiquitada. Nunca null: cero real si no hay ninguna. */
  ingreso_firme: number;
  /** Ídem `apartada`. Nunca null. */
  ingreso_apartado: number;
  /** Ídem `disponible`. Nunca null. */
  ingreso_disponible: number;
  /** `proforma_parametrico.ingresos_totales`. Null si no hay proforma cargada. */
  meta_ventas: number | null;
  /** Null cuando `meta_ventas` lo es — no hay contra qué faltar. */
  faltante_para_meta: number | null;
  inventario_vs_meta: number | null;
  pct_firme_sobre_meta: number | null;
  pct_cobrado: number | null;
  /** Null = "no disponible para tu alcance" (`puede_ver_costos`), nunca cero. */
  costo_total: number | null;
  hay_baseline: boolean;
  precio_promedio_unidad: number | null;
  unidades_break_even: number | null;
  faltan_para_break_even: number | null;
  erogado_obra: number | null;
  margen_sobre_obra_pct: number | null;
  /** Exposición máxima del flujo operativo (sin capital ni préstamos). Null sin flujo que medir. */
  capital_requerido: number | null;
  mes_pico: string | null;
  /** Null si el proyecto no tiene cap table todavía — no es lo mismo que "nadie ha aportado" (0). */
  capital_aportado: number | null;
  capital_comprometido: number | null;
  /**
   * Migración 041: con presupuesto (`hay_baseline`), valor − presupuesto total;
   * sin él, la utilidad a la fecha de `v_pyl`. Null sin permiso de costos.
   */
  utilidad_proyectada: number | null;
  /** En puntos porcentuales, igual que `v_pyl.margen_pct`. */
  margen_proyectado_pct: number | null;
  presupuestado_obra: number | null;
};

/**
 * `lectura.v_resumen_proyecto` (migración 034): los ocho KPIs y los datos de
 * meta de ventas / punto de equilibrio del resumen estilo Águilas. Cero
 * aritmética aquí — cada columna ya llegó calculada de Postgres (regla 2).
 */
export async function resumenDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<ResumenProyecto | null> {
  const [fila] = await seleccionarDe(
    alcance,
    vResumenProyectoInLectura,
    eq(vResumenProyectoInLectura.proyectoId, proyectoId),
  );

  if (!fila) return null;

  return {
    proyecto_id: exigirId(fila.proyectoId, "v_resumen_proyecto.proyecto_id"),
    ingreso_firme: numero(fila.ingresoFirme),
    ingreso_apartado: numero(fila.ingresoApartado),
    ingreso_disponible: numero(fila.ingresoDisponible),
    meta_ventas: numeroONull(fila.metaVentas),
    faltante_para_meta: numeroONull(fila.faltanteParaMeta),
    inventario_vs_meta: numeroONull(fila.inventarioVsMeta),
    pct_firme_sobre_meta: numeroONull(fila.pctFirmeSobreMeta),
    pct_cobrado: numeroONull(fila.pctCobrado),
    costo_total: numeroONull(fila.costoTotal),
    hay_baseline: fila.hayBaseline ?? false,
    precio_promedio_unidad: numeroONull(fila.precioPromedioUnidad),
    unidades_break_even: numeroONull(fila.unidadesBreakEven),
    faltan_para_break_even: numeroONull(fila.faltanParaBreakEven),
    erogado_obra: numeroONull(fila.erogadoObra),
    margen_sobre_obra_pct: numeroONull(fila.margenSobreObraPct),
    capital_requerido: numeroONull(fila.capitalRequerido),
    mes_pico: fila.mesPico,
    capital_aportado: numeroONull(fila.capitalAportado),
    capital_comprometido: numeroONull(fila.capitalComprometido),
    utilidad_proyectada: numeroONull(fila.utilidadProyectada),
    margen_proyectado_pct: numeroONull(fila.margenProyectadoPct),
    presupuestado_obra: numeroONull(fila.presupuestadoObra),
  };
}

export type MesAcumulado = {
  proyecto_id: string;
  mes: string;
  ingresos: number;
  egresos: number;
  neto: number;
  /** Suma corrida de TODO concepto — cobranza, egresos, capital, préstamos. */
  acumulado: number;
  /** Suma corrida solo de cobranza y egreso operativo — excluye capital y préstamos. */
  acumulado_operativo: number;
};

/**
 * `lectura.v_flujo_mensual_acumulado` (migración 034): el acumulado corrido
 * de `flujoMensual()`, ya sumado en Postgres. `acumulado_operativo` es el
 * que usa el KPI de capital requerido (task 033 §6, decisión 6).
 */
export async function flujoAcumulado(
  alcance: Alcance,
  proyectoId: string,
): Promise<MesAcumulado[]> {
  const filas = await seleccionarDe(
    alcance,
    vFlujoMensualAcumuladoInLectura,
    eq(vFlujoMensualAcumuladoInLectura.proyectoId, proyectoId),
  ).orderBy(asc(vFlujoMensualAcumuladoInLectura.mes));

  return filas.map((fila) => ({
    proyecto_id: exigirId(fila.proyectoId, "v_flujo_mensual_acumulado.proyecto_id"),
    mes: exigirId(fila.mes, "v_flujo_mensual_acumulado.mes"),
    ingresos: numero(fila.ingresos),
    egresos: numero(fila.egresos),
    neto: numero(fila.neto),
    acumulado: numero(fila.acumulado),
    acumulado_operativo: numero(fila.acumuladoOperativo),
  }));
}
