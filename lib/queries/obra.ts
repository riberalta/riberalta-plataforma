import { and, desc, eq, isNotNull } from "drizzle-orm";
// Relativos y con extensión: este módulo lo carga `lib/pruebas-obra.ts` desde
// node, igual que `lectura.ts` y `expediente.ts`. Ver `lib/inventario.ts`.
import { agregarEn, seleccionarDe, seleccionarEn, type Alcance } from "../db/alcance.ts";
import {
  avanceObraInCanonico,
  vContratosObraInLectura,
  vProveedoresInLectura,
  vTrazabilidadGastosInLectura,
} from "../db/schema.ts";
import { numero, numeroONull } from "./convertir.ts";
import { exigirId } from "./exigir.ts";

/**
 * Las consultas de Obra — task 020.
 *
 * Una función por consulta y **ninguna calcula**. El pagado por proveedor, el
 * saldo del contrato, el porcentaje ejercido y la reconciliación completa salen
 * de `lectura.v_proveedores` y `lectura.v_contratos_obra`, que los computan en
 * Postgres. Regla 2 del proyecto.
 *
 * ---------------------------------------------------------------------------
 * 🚨 El renglón sin beneficiario NO se filtra aquí
 * ---------------------------------------------------------------------------
 * `v_proveedores` devuelve un renglón con `tercero_id` nulo que agrupa los 22
 * gastos sin beneficiario ($23,804,956.49, el 9.4% del total). Es tentador
 * quitarlo en esta capa para que quien pinte la tabla no tenga que pensar en él
 * —y sería el error del task—: sin ese renglón el catálogo suma $230.3M y
 * **parece completo**.
 *
 * Sale entero, y `lib/obra.ts` decide qué hace la pantalla con él. Esconder un
 * descuadre que nadie descubre hasta que el cliente lo señala es justo lo que
 * este producto promete no hacer.
 */

/**
 * Un renglón de `lectura.v_proveedores`.
 *
 * `tercero_id` nulo **no es un dato faltante**: es el bucket de los gastos que
 * no traen beneficiario. Con él, la suma de los renglones reproduce el total de
 * egresos del proyecto al centavo.
 */
export type RenglonDeProveedor = {
  proyecto_id: string;
  /** Nulo en el bucket de gastos sin beneficiario. Ver el encabezado. */
  tercero_id: string | null;
  /** Nulo en el mismo caso, y solo en ése. */
  beneficiario: string | null;
  rfc: string | null;
  /**
   * 🚨 Se expone porque los contratistas que **además** son socios son donde
   * viven los terceros duplicados que descuadran `lectura.v_capital` (§14 del
   * task 020). La pantalla los tiene que poder señalar.
   */
  es_socio: boolean | null;
  movimientos: number;
  /** `sum()` sobre un grupo que existe: nunca nulo. */
  pagado: number;
  primer_pago: string | null;
  ultimo_pago: string | null;
  partidas: number;
  /** Nulo si los egresos del proyecto netearan cero (`nullif` del divisor). */
  pct_del_total: number | null;
  // --- La reconciliación, igual en los tres renglones del mismo proyecto ---
  egresos_proyecto: number;
  atribuido_proyecto: number;
  sin_beneficiario_proyecto: number;
};

/**
 * El catálogo de proveedores de un proyecto, del que más cobró al que menos.
 *
 * Trae **todos** los gastos y no solo los de la partida Obra: el catálogo es
 * general y la pantalla lo filtra. Así un proveedor de Gastos Legales no obliga
 * a una segunda vista que diga casi lo mismo.
 */
export async function proveedoresDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<RenglonDeProveedor[]> {
  const filas = await seleccionarDe(
    alcance,
    vProveedoresInLectura,
    eq(vProveedoresInLectura.proyectoId, proyectoId),
  ).orderBy(desc(vProveedoresInLectura.pagado));

  return filas.map((fila) => ({
    proyecto_id: exigirId(fila.proyectoId, "v_proveedores.proyecto_id"),
    // ⚠️ **`exigirId` NO va aquí.** Es la única columna clave del producto que
    // legítimamente llega nula, y tratarla como error tumbaría la pantalla justo
    // en el proyecto que más la necesita.
    tercero_id: fila.terceroId,
    beneficiario: fila.beneficiario,
    rfc: fila.rfc,
    es_socio: fila.esSocio,
    movimientos: numero(fila.movimientos),
    pagado: numero(fila.pagado),
    primer_pago: fila.primerPago,
    ultimo_pago: fila.ultimoPago,
    partidas: numero(fila.partidas),
    pct_del_total: numeroONull(fila.pctDelTotal),
    egresos_proyecto: numero(fila.egresosProyecto),
    atribuido_proyecto: numero(fila.atribuidoProyecto),
    sin_beneficiario_proyecto: numero(fila.sinBeneficiarioProyecto),
  }));
}

/**
 * Un proveedor concreto del proyecto, o `null`.
 *
 * Pide **proyecto y tercero**, no solo el tercero, y por la misma razón que el
 * expediente: `canonico.terceros` es de la organización, así que un supervisor
 * que alcanza dos proyectos podría pintar el acumulado de un proveedor bajo el
 * encabezado del proyecto equivocado. El `Alcance` impide que sea de otra
 * organización; esto impide que sea de otro proyecto.
 *
 * El `isNotNull` no es defensivo: sin él, la URL `/obra/undefined` no encontraría
 * nada, pero una consulta por el bucket sin beneficiario devolvería un "proveedor
 * sin nombre" con $23.8M, que es una ficha que no significa nada.
 */
export async function proveedor(
  alcance: Alcance,
  proyectoId: string,
  terceroId: string,
): Promise<RenglonDeProveedor | null> {
  const [fila] = await seleccionarDe(
    alcance,
    vProveedoresInLectura,
    and(
      eq(vProveedoresInLectura.proyectoId, proyectoId),
      eq(vProveedoresInLectura.terceroId, terceroId),
      isNotNull(vProveedoresInLectura.terceroId),
    ),
  );

  if (!fila) return null;

  return {
    proyecto_id: exigirId(fila.proyectoId, "v_proveedores.proyecto_id"),
    tercero_id: fila.terceroId,
    beneficiario: fila.beneficiario,
    rfc: fila.rfc,
    es_socio: fila.esSocio,
    movimientos: numero(fila.movimientos),
    pagado: numero(fila.pagado),
    primer_pago: fila.primerPago,
    ultimo_pago: fila.ultimoPago,
    partidas: numero(fila.partidas),
    pct_del_total: numeroONull(fila.pctDelTotal),
    egresos_proyecto: numero(fila.egresosProyecto),
    atribuido_proyecto: numero(fila.atribuidoProyecto),
    sin_beneficiario_proyecto: numero(fila.sinBeneficiarioProyecto),
  };
}

/** El estatus de un contrato. Declarado, nunca derivado de fechas. */
export type EstatusContrato = "vigente" | "terminado" | "cancelado";

/** Un renglón de `lectura.v_contratos_obra`. */
export type ContratoDeObra = {
  contrato_id: string;
  proyecto_id: string;
  tercero_id: string;
  contratista: string;
  partida_id: string;
  partida: string;
  codigo: string | null;
  descripcion: string | null;
  contratado: number;
  anticipo_pct: number | null;
  retencion_pct: number | null;
  fecha_firma: string | null;
  fecha_inicio: string | null;
  fecha_fin_pactada: string | null;
  estatus: EstatusContrato;
  /**
   * 🚨 **0 y no null cuando no hay pagos asignados**, por decisión de la 024. Un
   * contrato firmado sin ejercer no es una ausencia de dato: es la afirmación
   * más importante que la pantalla puede hacer. Pintarlo «—» escondería
   * justamente el contrato que no ha arrancado.
   */
  pagado: number;
  movimientos: number;
  saldo: number;
  /** Null solo si el contrato fuera de monto cero (`nullif` del divisor). */
  pct_ejercido: number | null;
  nota: string | null;
  /** Task 060 (migración 046): el PDF del contrato, si se ligó. */
  documento_id: string | null;
  documento_nombre: string | null;
};

function aContrato(fila: {
  contratoId: string | null;
  proyectoId: string | null;
  terceroId: string | null;
  contratista: string | null;
  partidaId: string | null;
  partida: string | null;
  codigo: string | null;
  descripcion: string | null;
  contratado: string | null;
  anticipoPct: string | null;
  retencionPct: string | null;
  fechaFirma: string | null;
  fechaInicio: string | null;
  fechaFinPactada: string | null;
  estatus: string | null;
  pagado: string | null;
  movimientos: number | null;
  saldo: string | null;
  pctEjercido: string | null;
  nota: string | null;
  documentoId: string | null;
  documentoNombre: string | null;
}): ContratoDeObra {
  return {
    contrato_id: exigirId(fila.contratoId, "v_contratos_obra.contrato_id"),
    proyecto_id: exigirId(fila.proyectoId, "v_contratos_obra.proyecto_id"),
    // Los tres `join` de la vista son internos, así que estas tres no pueden
    // llegar nulas sin que la vista haya cambiado de forma.
    tercero_id: exigirId(fila.terceroId, "v_contratos_obra.tercero_id"),
    contratista: exigirId(fila.contratista, "v_contratos_obra.contratista"),
    partida_id: exigirId(fila.partidaId, "v_contratos_obra.partida_id"),
    partida: exigirId(fila.partida, "v_contratos_obra.partida"),
    codigo: fila.codigo,
    descripcion: fila.descripcion,
    contratado: numero(fila.contratado),
    anticipo_pct: numeroONull(fila.anticipoPct),
    retencion_pct: numeroONull(fila.retencionPct),
    fecha_firma: fila.fechaFirma,
    fecha_inicio: fila.fechaInicio,
    fecha_fin_pactada: fila.fechaFinPactada,
    estatus: fila.estatus as EstatusContrato,
    // `numero()` y no `numeroONull()`: la vista ya hizo el `coalesce` y aquí
    // convertirlo a null desharía la decisión de la 024.
    pagado: numero(fila.pagado),
    movimientos: numero(fila.movimientos),
    saldo: numero(fila.saldo),
    pct_ejercido: numeroONull(fila.pctEjercido),
    nota: fila.nota,
    documento_id: fila.documentoId,
    documento_nombre: fila.documentoNombre,
  };
}

/** Los contratos de un proyecto, del mayor monto contratado al menor. */
export async function contratosDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<ContratoDeObra[]> {
  const filas = await seleccionarDe(
    alcance,
    vContratosObraInLectura,
    eq(vContratosObraInLectura.proyectoId, proyectoId),
  ).orderBy(desc(vContratosObraInLectura.contratado));

  return filas.map(aContrato);
}

/**
 * Un pago que compone el acumulado de un contratista.
 *
 * Es un renglón de `lectura.v_trazabilidad_gastos`, con las dos columnas que la
 * 025 agregó. No se reusa `MovimientoDeGasto` de `lectura.ts` porque aquélla no
 * expone `contrato_id`, y aquí esa columna **es la pantalla**: es la que
 * distingue el pago ya asignado a un contrato del que falta por asignar.
 */
export type PagoDeContratista = {
  gasto_id: string;
  fecha: string;
  concepto: string;
  monto: number;
  partida: string;
  origen: string;
  nombre_archivo: string | null;
  hoja: string | null;
  fila: string | null;
  /** Nulo mientras el pago no se asigne a un contrato. Es lo normal. */
  contrato_id: string | null;
};

/**
 * Los pagos de un contratista dentro de un proyecto, del más reciente al más
 * antiguo.
 *
 * 🚨 **Filtra por `beneficiario_id`, nunca por nombre**, y esa es la razón de
 * ser de la migración 025. Medido contra producción el 13-ago-2026:
 * `Honorarios CI Banco` ($1,988,325.80 en 4 pagos), `Honorarios CI Banco 3122`
 * ($1,280,800.00 en 5) y `Honorarios CI Banco 3123` ($1,804,800.00 en 8) son
 * tres terceros distintos y **los tres tienen gastos**. Un
 * `like 'Honorarios CI Banco%'` devolvería $5,073,925.80 donde el catálogo, que
 * agrupa por id, dice $1,988,325.80 — esta ficha y el catálogo contradiciéndose
 * por 2.5×, producido por el código.
 *
 * Es la misma regla que ya aplicaba a las partidas desde la 016: ningún nombre
 * del catálogo del cliente se escribe en una consulta.
 *
 * Filtra también por proyecto: `canonico.terceros` es de la organización, así
 * que un supervisor que alcanza dos proyectos vería mezclados los pagos de los
 * dos bajo el encabezado de uno.
 */
export async function pagosDeContratista(
  alcance: Alcance,
  proyectoId: string,
  terceroId: string,
): Promise<PagoDeContratista[]> {
  const filas = await seleccionarDe(
    alcance,
    vTrazabilidadGastosInLectura,
    and(
      eq(vTrazabilidadGastosInLectura.proyectoId, proyectoId),
      eq(vTrazabilidadGastosInLectura.beneficiarioId, terceroId),
    ),
  ).orderBy(desc(vTrazabilidadGastosInLectura.fecha));

  return filas.map((fila) => ({
    gasto_id: exigirId(fila.gastoId, "v_trazabilidad_gastos.gasto_id"),
    fecha: exigirId(fila.fecha, "v_trazabilidad_gastos.fecha"),
    concepto: exigirId(fila.concepto, "v_trazabilidad_gastos.concepto"),
    monto: numero(fila.monto),
    partida: exigirId(fila.partida, "v_trazabilidad_gastos.partida"),
    origen: exigirId(fila.origen, "v_trazabilidad_gastos.origen"),
    nombre_archivo: fila.nombreArchivo,
    hoja: fila.hoja,
    fila: fila.fila,
    contrato_id: fila.contratoId,
  }));
}

/**
 * Cuántos contratos hay y cuánto suman, **en una sola consulta**.
 *
 * Va por `agregarEn()` y no sumando `contratosDelProyecto()` en la banda, por la
 * regla 2: ninguna métrica la computa TypeScript. Y va junto con el conteo en la
 * misma llamada porque `contarEn()` más una suma aparte son dos consultas, o sea
 * dos instantes — una banda que diga "3 contratos" al lado de la suma de 2 es la
 * misma clase de mentira que documenta `agregarEn()`, más barata de producir.
 *
 * `contratado` llega **null cuando no hay contratos**, y se conserva: "no hay
 * nada que sumar" y "los contratos suman cero" son afirmaciones distintas, y en
 * esta pantalla la primera es la que hay hoy.
 */
export async function resumenDeContratos(
  alcance: Alcance,
  proyectoId: string,
): Promise<{ contratos: number; contratado: number | null }> {
  const resultado = await agregarEn(
    alcance,
    vContratosObraInLectura,
    { contratado: vContratosObraInLectura.contratado },
    eq(vContratosObraInLectura.proyectoId, proyectoId),
  );

  return { contratos: resultado.filas, contratado: resultado.contratado };
}

/**
 * Los contratos de un contratista dentro de un proyecto.
 *
 * Un contratista puede tener varios: obra civil y acabados son dos contratos del
 * mismo tercero, y por eso el pagado se liga con `gastos.contrato_id` explícito
 * en vez de derivarse — dos contratos solapados serían indistinguibles y el
 * error repartiría mal en lugar de reventar (Decisión 3 del task 020).
 */
export async function contratosDeContratista(
  alcance: Alcance,
  proyectoId: string,
  terceroId: string,
): Promise<ContratoDeObra[]> {
  const filas = await seleccionarDe(
    alcance,
    vContratosObraInLectura,
    and(
      eq(vContratosObraInLectura.proyectoId, proyectoId),
      eq(vContratosObraInLectura.terceroId, terceroId),
    ),
  ).orderBy(desc(vContratosObraInLectura.contratado));

  return filas.map(aContrato);
}

/** Un corte de `canonico.avance_obra` — la curva-S, por concepto y fecha. */
export type CorteDeAvance = {
  concepto: string;
  nivel: string | null;
  porcentaje: number;
  fecha_corte: string;
  nota: string | null;
};

/**
 * Todos los cortes de avance físico de un proyecto, del más reciente al más
 * antiguo. `canonico.avance_obra` no tiene vista de `lectura` propia todavía
 * (task 013, 3-sep-2026, primera vez que se puebla) — es tabla directa, sin
 * agregación que Postgres tenga que hacer, así que `seleccionarEn()` es la
 * puerta correcta, no `seleccionarDe()`.
 */
export async function avanceDeObra(
  alcance: Alcance,
  proyectoId: string,
): Promise<CorteDeAvance[]> {
  const filas = await seleccionarEn(
    alcance,
    avanceObraInCanonico,
    eq(avanceObraInCanonico.proyectoId, proyectoId),
  ).orderBy(desc(avanceObraInCanonico.fechaCorte));

  return filas.map((fila) => ({
    concepto: fila.concepto,
    nivel: fila.nivel,
    porcentaje: numero(fila.porcentaje),
    fecha_corte: fila.fechaCorte,
    nota: fila.nota,
  }));
}
