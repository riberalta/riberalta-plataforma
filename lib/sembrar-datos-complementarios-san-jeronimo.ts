import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import {
  actualizarEn,
  alcanceDeUsuarioId,
  insertarEn,
  seleccionarEn,
  type Alcance,
} from "./db/alcance.ts";
import { db } from "./db/index.ts";
import {
  avanceObraInCanonico,
  contratosObraInCanonico,
  gastosInCanonico,
  licenciasInCanonico,
  organizacionesInCanonico,
  partidasInCanonico,
  planPagosInCanonico,
  presupuestoInCanonico,
  proyectosInCanonico,
  tercerosInCanonico,
  unidadesVentaInCanonico,
  usuariosInCanonico,
} from "./db/schema.ts";

/**
 * Siembra lo que le falta a San Jerónimo para estar completo de punta a
 * punta — task 013, Fase 6, 3-sep-2026. Decisión de Alex: San Jerónimo es
 * la Fase 0 del piloto — el proyecto de referencia que hay que dejar
 * completo antes de subir proyectos reales — y pidió generar toda la data
 * sintética que faltara para lograrlo, con la misma condición de siempre:
 * ajustada, documentada, y solo donde de verdad no hay un dato real del
 * que partir.
 *
 *   npm run datos-complementarios:sembrar-san-jeronimo
 *
 * ---------------------------------------------------------------------------
 * De dónde sale cada pieza — nada se inventa sin decir de dónde salió
 * ---------------------------------------------------------------------------
 * 1. **Presupuesto** (`canonico.presupuesto`) — de la plantilla `PRESUPUESTO`
 *    de `generar_san_jeronimo_sintetico.py`, sumado por partida. Es el mismo
 *    número que ya generó los gastos reales, no uno nuevo. Donde el real se
 *    generó con un factor (`FACTOR_REAL`), el presupuesto es el monto ANTES
 *    de ese factor — Imprevistos, por ejemplo, va a mostrar un sobrecosto
 *    real del 35% contra este presupuesto, a propósito ("ruido" que el
 *    generador ya documentaba).
 * 2. **Plan de pagos** (`canonico.plan_pagos`) — misma fórmula que
 *    `generar_ingresos()` del generador (20% anticipo al mes de venta, 60%
 *    en mensualidades, 20% finiquito), aplicada al `fecha_venta` real que
 *    ya tiene cada `unidades_venta` (task 013, 3-sep-2026, sesión anterior).
 *    A propósito **sin** reproducir el atraso de 2 meses que el generador
 *    aplicó a 7 unidades al azar: eso es lo que hace que "programado" y
 *    "recibido" no sean idénticos — la diferencia sale del dato real ya
 *    cargado, no de inventar una diferencia.
 * 3. **Contrato de obra** (`canonico.contratos_obra`) — un contrato con
 *    "Constructora Obra Real SA de CV", que ya es el único beneficiario de
 *    los $429,630,625.25 en gastos de la partida Obra (50 movimientos,
 *    verificado contra producción). `monto_contratado` usa el presupuesto
 *    ANTES del ahorro del 10% ($477,367,361.52, mismo origen que el punto
 *    1) — así el contrato muestra el ahorro real de la obra, no un empate
 *    artificial contra lo pagado. `anticipo_pct`/`retencion_pct` (30%/5%)
 *    son supuestos típicos de un contrato de obra en México, sin dato real
 *    del que partir — documentado como supuesto, no como hecho.
 * 4. **Avance de obra / curva-S** (`canonico.avance_obra`) — sin dato real
 *    ni fuente previa. Seis categorías (cimentación, subestructura,
 *    estructura, acabados, carpintería, terminados — las mismas que salieron
 *    de la junta del 24-ago-2026 con Manuel y Alberto, `roadmap.md` Fase 6)
 *    distribuidas en fases secuenciales dentro de la ventana de Obra
 *    (meses 6-30 del generador), cada una con una curva suave (smoothstep)
 *    de 0% a 100% — fórmula fija, no números sueltos por mes.
 * 5. **Licencias** (`canonico.licencias`) — sin dato real. Seis licencias
 *    típicas de un desarrollo residencial en México, con fechas de trámite
 *    ANCLADAS AL CALENDARIO REAL (no a la línea de tiempo sintética del
 *    proyecto, que empieza en oct-2026): la vigencia de una licencia se
 *    evalúa contra `current_date` en `lectura.v_licencias_alerta`, así que
 *    fechas dentro de la ventana sintética (oct-2026 a mar-2029) saldrían
 *    casi todas "vigente" sin ningún caso "vencida" o "por vencer" que
 *    mostrar. Se ancló a 2026 real para que la pantalla de alertas tenga
 *    los tres casos: vigente, por vencer, y vencida.
 *
 * ---------------------------------------------------------------------------
 * Idempotente
 * ---------------------------------------------------------------------------
 * Cada sub-siembra revisa si ya hay filas antes de escribir, igual que
 * `sembrar-inventario-san-jeronimo.ts`. Se puede volver a correr sin
 * duplicar nada; lo que ya existe se deja tal cual.
 */

const COSTO_OBRA_M2_ANTES_DEL_AHORRO = 477_367_361.52;
const FACTOR_AHORRO_OBRA = 0.9; // mismo factor que FACTOR_REAL["Obra"] del generador

const MES_ARRANQUE_ANIO = 2026;
const MES_ARRANQUE_MES = 10; // el generador arranca en oct-2026, igual que el ETL

/** Igual que `mes_a_fecha()` del generador: mes 1 = oct-2026, avanza sin envolverse en 12. */
function mesAFecha(mesRelativo: number): string {
  const total = MES_ARRANQUE_MES - 1 + (mesRelativo - 1);
  const anio = MES_ARRANQUE_ANIO + Math.floor(total / 12);
  const mes = (total % 12) + 1;
  return `${anio}-${String(mes).padStart(2, "0")}-15`;
}

/** Inverso de `mesAFecha()`: de una fecha real a su mes relativo del proyecto. */
function fechaAMes(fechaIso: string): number {
  const [anio, mes] = fechaIso.split("-").map(Number) as [number, number];
  const total = (anio - MES_ARRANQUE_ANIO) * 12 + (mes - MES_ARRANQUE_MES);
  return total + 1;
}

function comoMoneda(numero: number): string {
  return numero.toFixed(2);
}

async function main(): Promise<void> {
  const proyectoSlug = process.argv[2] ?? "san_jeronimo";
  const orgSlug = process.argv[3] ?? "riberalta";

  const [org] = await db
    .select({ id: organizacionesInCanonico.id })
    .from(organizacionesInCanonico)
    .where(eq(organizacionesInCanonico.slug, orgSlug))
    .limit(1);
  if (!org) throw new Error(`No existe ninguna organización con slug "${orgSlug}".`);

  const [proyecto] = await db
    .select({ id: proyectosInCanonico.id })
    .from(proyectosInCanonico)
    .where(
      and(
        eq(proyectosInCanonico.organizacionId, org.id),
        eq(proyectosInCanonico.slug, proyectoSlug),
      ),
    )
    .limit(1);
  if (!proyecto) throw new Error(`No existe ningún proyecto "${proyectoSlug}" en "${orgSlug}".`);

  const [operador] = await db
    .select({ id: usuariosInCanonico.id, email: usuariosInCanonico.email })
    .from(usuariosInCanonico)
    .where(
      and(
        eq(usuariosInCanonico.organizacionId, org.id),
        eq(usuariosInCanonico.activo, true),
      ),
    )
    .limit(1);
  if (!operador) throw new Error(`No hay ningún usuario activo en "${orgSlug}".`);

  const alcance = await alcanceDeUsuarioId(operador.id);
  if (!alcance || !alcance.proyectoIds.includes(proyecto.id)) {
    throw new Error(`${operador.email} no alcanza el proyecto "${proyectoSlug}".`);
  }

  const partidas = await db
    .select({ id: partidasInCanonico.id, nombre: partidasInCanonico.nombre })
    .from(partidasInCanonico)
    .where(eq(partidasInCanonico.organizacionId, org.id));
  const partidaPorNombre = new Map(partidas.map((p) => [p.nombre, p.id]));
  function partidaId(nombre: string): string {
    const id = partidaPorNombre.get(nombre);
    if (!id) throw new Error(`No existe la partida "${nombre}" en "${orgSlug}".`);
    return id;
  }

  await sembrarPresupuesto(alcance, proyecto.id, partidaId);
  await sembrarPlanPagos(alcance, org.id, proyecto.id);
  await sembrarContrato(alcance, org.id, proyecto.id, partidaId, operador.id);
  await sembrarAvanceObra(alcance, proyecto.id);
  await sembrarLicencias(alcance, proyecto.id);
}

// ---------------------------------------------------------------------------
// 1. Presupuesto
// ---------------------------------------------------------------------------

/** `(partida, monto)` — suma por partida de `PRESUPUESTO` del generador, ANTES de FACTOR_REAL. */
const PRESUPUESTO_POR_PARTIDA: ReadonlyArray<readonly [string, number]> = [
  ["Terreno", 178_323_000.0],
  ["Obra", COSTO_OBRA_M2_ANTES_DEL_AHORRO],
  ["TramitesyLicencias", 33_070_455.0],
  ["MarketingyComerzialización", 10_822_788.0],
  ["EstudiosyProyectos", 21_645_576.0],
  ["Imprevistos", 37_879_758.0],
  ["Gestion Inmobiliaria", 37_879_758.0],
  ["Gastos Legales y Notariales", 10_000_000.0],
  ["Ventas", 37_879_758.0], // comisiones — PRESUPUESTO_COMISIONES del generador
];

async function sembrarPresupuesto(
  alcance: Alcance,
  proyectoId: string,
  partidaId: (nombre: string) => string,
): Promise<void> {
  const yaExiste = await seleccionarEn(
    alcance,
    presupuestoInCanonico,
    eq(presupuestoInCanonico.proyectoId, proyectoId),
  );
  if (yaExiste.length > 0) {
    console.log(`Presupuesto: ya hay ${yaExiste.length} filas — no se toca.`);
    return;
  }

  for (const [nombrePartida, monto] of PRESUPUESTO_POR_PARTIDA) {
    await insertarEn(alcance, presupuestoInCanonico, proyectoId, {
      partidaId: partidaId(nombrePartida),
      etiquetaVersion: "baseline",
      monto: comoMoneda(monto),
      origen: "reconstruido",
      fuenteRef: {
        metodologia:
          "Suma por partida de PRESUPUESTO en generar_san_jeronimo_sintetico.py, " +
          "ANTES de FACTOR_REAL — el mismo número que generó los gastos reales.",
      },
      businessKey: `presupuesto:${nombrePartida}:baseline`,
    });
  }
  console.log(`Presupuesto: ${PRESUPUESTO_POR_PARTIDA.length} partidas sembradas.`);
}

// ---------------------------------------------------------------------------
// 2. Plan de pagos
// ---------------------------------------------------------------------------

async function sembrarPlanPagos(
  alcance: Alcance,
  orgId: string,
  proyectoId: string,
): Promise<void> {
  const yaExiste = await seleccionarEn(
    alcance,
    planPagosInCanonico,
    eq(planPagosInCanonico.proyectoId, proyectoId),
  );
  if (yaExiste.length > 0) {
    console.log(`Plan de pagos: ya hay ${yaExiste.length} filas — no se toca.`);
    return;
  }

  const unidades = await seleccionarEn(
    alcance,
    unidadesVentaInCanonico,
    eq(unidadesVentaInCanonico.proyectoId, proyectoId),
  );

  const N_MESES = 30;
  let filas = 0;

  for (const unidad of unidades) {
    if (!unidad.precioLista || !unidad.fechaVenta) continue;
    const precio = Number(unidad.precioLista);
    const mesVenta = fechaAMes(unidad.fechaVenta);

    const anticipo = precio * 0.2;
    const finiquito = precio * 0.2;
    const mensualTotal = precio * 0.6;

    const mesIniMensual = mesVenta + 1;
    const mesFinMensual = Math.min(Math.max(mesIniMensual + 2, 28), N_MESES - 1);
    const nMensualidades = Math.max(1, mesFinMensual - mesIniMensual + 1);
    const montoMensualidad = mensualTotal / nMensualidades;

    await insertarEn(alcance, planPagosInCanonico, proyectoId, {
      unidadVentaId: unidad.id,
      clienteId: unidad.clienteId,
      concepto: "anticipo",
      numeroPago: null,
      monto: comoMoneda(anticipo),
      fechaProgramada: unidad.fechaVenta,
      origen: "reconstruido",
      fuenteRef: {
        metodologia:
          "20% de precio_lista al mes de venta — misma fórmula que generar_ingresos() " +
          "del generador, sin el atraso de 2 meses que sí trae pagos_recibidos en 7 unidades.",
      },
      businessKey: `plan:${unidad.etiqueta}:anticipo`,
    });
    filas++;

    for (let i = 0; i < nMensualidades; i++) {
      const mesPago = mesIniMensual + i;
      if (mesPago > N_MESES) continue;
      await insertarEn(alcance, planPagosInCanonico, proyectoId, {
        unidadVentaId: unidad.id,
        clienteId: unidad.clienteId,
        concepto: "mensualidad",
        numeroPago: i + 1,
        monto: comoMoneda(montoMensualidad),
        fechaProgramada: mesAFecha(mesPago),
        origen: "reconstruido",
        fuenteRef: {
          metodologia:
            "60% de precio_lista repartido entre mes_venta+1 y el cierre — misma " +
            "fórmula que generar_ingresos() del generador.",
        },
        businessKey: `plan:${unidad.etiqueta}:mensualidad:${i + 1}`,
      });
      filas++;
    }

    const mesFiniquito = Math.min(N_MESES, mesVenta + 26);
    await insertarEn(alcance, planPagosInCanonico, proyectoId, {
      unidadVentaId: unidad.id,
      clienteId: unidad.clienteId,
      concepto: "finiquito",
      numeroPago: null,
      monto: comoMoneda(finiquito),
      fechaProgramada: mesAFecha(mesFiniquito),
      origen: "reconstruido",
      fuenteRef: {
        metodologia: "20% de precio_lista al cierre — misma fórmula que generar_ingresos().",
      },
      businessKey: `plan:${unidad.etiqueta}:finiquito`,
    });
    filas++;
  }

  console.log(`Plan de pagos: ${filas} renglones sembrados sobre ${unidades.length} unidades.`);
}

// ---------------------------------------------------------------------------
// 3. Contrato de obra
// ---------------------------------------------------------------------------

async function sembrarContrato(
  alcance: Alcance,
  orgId: string,
  proyectoId: string,
  partidaId: (nombre: string) => string,
  operadorId: string,
): Promise<void> {
  const [constructora] = await db
    .select({ id: tercerosInCanonico.id })
    .from(tercerosInCanonico)
    .where(
      and(
        eq(tercerosInCanonico.organizacionId, orgId),
        eq(tercerosInCanonico.nombre, "Constructora Obra Real SA de CV"),
      ),
    )
    .limit(1);
  if (!constructora) {
    throw new Error(
      '"Constructora Obra Real SA de CV" no existe — ¿se cargó Conglomerado de Gastos completo?',
    );
  }

  const yaExiste = await seleccionarEn(
    alcance,
    contratosObraInCanonico,
    eq(contratosObraInCanonico.proyectoId, proyectoId),
  );

  let contratoId: string;
  if (yaExiste.length > 0) {
    console.log(`Contratos de obra: ya hay ${yaExiste.length} filas — no se toca.`);
    contratoId = yaExiste[0]!.id;
  } else {
    const [creado] = await insertarEn(alcance, contratosObraInCanonico, proyectoId, {
      terceroId: constructora.id,
      partidaId: partidaId("Obra"),
      codigo: "OBRA-SJ-001",
      descripcion: "Obra gris, instalaciones y acabados — ciclo completo del proyecto",
      montoContratado: comoMoneda(COSTO_OBRA_M2_ANTES_DEL_AHORRO),
      // Supuestos típicos de un contrato de obra en México — sin dato real
      // del que partir, documentado como supuesto en fuenteRef, no como hecho.
      anticipoPct: "30.00",
      retencionPct: "5.00",
      fechaFirma: mesAFecha(6),
      fechaInicio: mesAFecha(6),
      fechaFinPactada: mesAFecha(30),
      estatus: "terminado",
      nota:
        `Real pagado: $${comoMoneda(COSTO_OBRA_M2_ANTES_DEL_AHORRO * FACTOR_AHORRO_OBRA)} ` +
        `(${(FACTOR_AHORRO_OBRA * 100).toFixed(0)}% del contratado) — ahorro del ` +
        `${((1 - FACTOR_AHORRO_OBRA) * 100).toFixed(0)}%, ya reflejado en canonico.gastos.`,
      origen: "reconstruido",
      fuenteRef: {
        monto_contratado:
          "Presupuesto de Obra ANTES de FACTOR_REAL (generar_san_jeronimo_sintetico.py) " +
          "— el mismo número que produjo el ahorro real del 10% ya cargado en gastos.",
        anticipo_pct_retencion_pct:
          "Supuesto típico de un contrato de obra en México (30%/5%), sin dato real " +
          "del que partir — no confundir con un hecho capturado.",
        fechas: "Ventana de Obra del generador (VENTANA[Obra] = meses 6-30).",
      },
      businessKey: "contrato:obra-sj-001",
      creadoPor: operadorId,
    });
    contratoId = creado!.id as string;
    console.log("Contratos de obra: 1 contrato sembrado (Constructora Obra Real SA de CV).");
  }

  // Sin esto, `lectura.v_contratos_obra` muestra $0 pagado contra un
  // contrato de $477M — no es "sin dato", es un vínculo que faltaba
  // tender, mismo espíritu que `unidad_venta_componente` en el script de
  // inventario. Solo los gastos de San Jerónimo de este beneficiario que
  // TODAVÍA no tienen contrato — no toca los de Ahuehuetes ni pisa un
  // vínculo ya puesto a mano.
  const ligados = await actualizarEn(
    alcance,
    gastosInCanonico,
    { contratoId },
    eq(gastosInCanonico.proyectoId, proyectoId),
    eq(gastosInCanonico.beneficiarioId, constructora.id),
    isNull(gastosInCanonico.contratoId),
  );
  console.log(`Contratos de obra: ${ligados.length} gastos ligados al contrato.`);
}

// ---------------------------------------------------------------------------
// 4. Avance de obra / curva-S
// ---------------------------------------------------------------------------

/** `[concepto, mesInicio, mesFin]` — fases secuenciales dentro de la ventana de Obra (6-30). */
const FASES_OBRA: ReadonlyArray<readonly [string, number, number]> = [
  ["Cimentación", 6, 10],
  ["Subestructura", 8, 14],
  ["Estructura", 12, 20],
  ["Acabados", 16, 26],
  ["Carpintería", 20, 28],
  ["Terminados", 24, 30],
];

/** Smoothstep: 0 antes de inicio, 100 después de fin, curva suave entre los dos. */
function porcentajeSuave(mes: number, inicio: number, fin: number): number {
  if (mes < inicio) return 0;
  if (mes >= fin) return 100;
  const t = (mes - inicio) / (fin - inicio);
  return Math.round(t * t * (3 - 2 * t) * 100 * 100) / 100;
}

async function sembrarAvanceObra(
  alcance: Alcance,
  proyectoId: string,
): Promise<void> {
  const yaExiste = await seleccionarEn(
    alcance,
    avanceObraInCanonico,
    eq(avanceObraInCanonico.proyectoId, proyectoId),
  );
  if (yaExiste.length > 0) {
    console.log(`Avance de obra: ya hay ${yaExiste.length} filas — no se toca.`);
    return;
  }

  let filas = 0;
  for (const [concepto, inicio, fin] of FASES_OBRA) {
    for (let mes = 6; mes <= 30; mes++) {
      const porcentaje = porcentajeSuave(mes, inicio, fin);
      // Antes de que la fase arranque, no hay nada que registrar todavía —
      // igual que el resto del proyecto, null/ausente en vez de un 0% que
      // parece medido y no lo es.
      // Antes de que la fase arranque no hay nada que registrar todavía —
      // se salta por completo, no se inserta un 0% que parece medido y no
      // lo es. Después de que termina SÍ se sigue insertando en 100%: una
      // curva-S que se corta al llegar a 100% dibuja una línea que termina
      // en el aire, no una que se aplana.
      if (mes < inicio) continue;
      await insertarEn(alcance, avanceObraInCanonico, proyectoId, {
        concepto,
        nivel: null,
        porcentaje: porcentaje.toFixed(2),
        fechaCorte: mesAFecha(mes),
        gastoId: null,
        nota:
          mes === inicio
            ? "Curva-S reconstruida (task 013, 3-sep-2026) — fórmula smoothstep " +
              "por fase, sin dato real de avance físico del que partir."
            : null,
      });
      filas++;
    }
  }

  console.log(`Avance de obra: ${filas} cortes mensuales sembrados en ${FASES_OBRA.length} fases.`);
}

// ---------------------------------------------------------------------------
// 5. Licencias
// ---------------------------------------------------------------------------

/**
 * Fechas ancladas al calendario REAL (2026), no a la línea de tiempo
 * sintética del proyecto (oct-2026 a mar-2029) — `lectura.v_licencias_alerta`
 * evalúa contra `current_date`, así que fechas dentro de la ventana sintética
 * saldrían casi todas "vigente" sin un solo caso "por vencer" o "vencida"
 * que mostrar. Narrativa: los permisos se tramitan ANTES de que arranque la
 * obra (oct-2026), en la primera mitad de 2026 — coherente con el calendario
 * real de hoy (3-sep-2026).
 */
const LICENCIAS: ReadonlyArray<{
  nombre: string;
  dependencia: string;
  folio: string;
  estatus: "vigente" | "vencida";
  fechaSolicitud: string;
  fechaObtencion: string;
  fechaVencimiento: string | null;
}> = [
  {
    nombre: "Manifestación de Impacto Ambiental",
    dependencia: "Secretaría de Medio Ambiente y Recursos Naturales",
    folio: "MIA-2026-0341",
    estatus: "vigente",
    fechaSolicitud: "2026-03-10",
    fechaObtencion: "2026-05-15",
    fechaVencimiento: null, // válida por la vigencia del proyecto autorizado, no vence
  },
  {
    nombre: "Uso de Suelo",
    dependencia: "Dirección de Desarrollo Urbano Municipal",
    folio: "US-2026-1187",
    estatus: "vigente",
    fechaSolicitud: "2026-02-01",
    fechaObtencion: "2026-04-20",
    fechaVencimiento: "2028-04-20",
  },
  {
    nombre: "Licencia de Construcción",
    dependencia: "Dirección de Obras Públicas Municipal",
    folio: "LC-2026-0592",
    estatus: "vigente",
    fechaSolicitud: "2026-04-01",
    fechaObtencion: "2026-06-10",
    fechaVencimiento: "2026-10-18", // ~45 días desde hoy (3-sep-2026) — por vencer
  },
  {
    nombre: "Factibilidad de Agua y Drenaje",
    dependencia: "Organismo Operador de Agua Potable",
    folio: "FAD-2026-0812",
    estatus: "vigente",
    fechaSolicitud: "2026-03-15",
    fechaObtencion: "2026-05-01",
    fechaVencimiento: "2027-05-01",
  },
  {
    nombre: "Registro de Director Responsable de Obra",
    dependencia: "Colegio de Ingenieros Civiles",
    folio: "DRO-2026-0203",
    estatus: "vigente",
    fechaSolicitud: "2026-05-01",
    fechaObtencion: "2026-06-01",
    fechaVencimiento: "2027-06-01",
  },
  {
    nombre: "Permiso de Publicidad y Venta",
    dependencia: "Dirección de Comercio Municipal",
    folio: "PPV-2025-0447",
    estatus: "vencida",
    fechaSolicitud: "2025-04-01",
    fechaObtencion: "2025-05-20",
    fechaVencimiento: "2026-05-20", // ya pasó respecto a hoy (3-sep-2026)
  },
];

async function sembrarLicencias(
  alcance: Alcance,
  proyectoId: string,
): Promise<void> {
  const yaExiste = await seleccionarEn(
    alcance,
    licenciasInCanonico,
    eq(licenciasInCanonico.proyectoId, proyectoId),
  );
  if (yaExiste.length > 0) {
    console.log(`Licencias: ya hay ${yaExiste.length} filas — no se toca.`);
    return;
  }

  for (const licencia of LICENCIAS) {
    await insertarEn(alcance, licenciasInCanonico, proyectoId, {
      nombre: licencia.nombre,
      dependencia: licencia.dependencia,
      folio: licencia.folio,
      estatus: licencia.estatus,
      fechaSolicitud: licencia.fechaSolicitud,
      fechaObtencion: licencia.fechaObtencion,
      fechaVencimiento: licencia.fechaVencimiento,
      responsableId: null,
      recordatorioDias: 60,
      costo: null, // sin dato real del que partir — no se inventa un monto
      nota:
        "Sembrada el 3-sep-2026 (task 013) — seis licencias típicas de un desarrollo " +
        "residencial en México, sin dato real del cliente. Fechas ancladas al " +
        "calendario real de 2026, no a la línea de tiempo sintética del proyecto.",
    });
  }

  console.log(`Licencias: ${LICENCIAS.length} licencias sembradas.`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
