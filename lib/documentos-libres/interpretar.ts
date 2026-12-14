import { centavosDe, normalizar, periodicidadesDelTexto, respaldada, type ClaseDeCifra, type IndiceDeCifras } from "./candado-cifras.ts";
import type { Cifra, Extraccion, TerminosObra, TerminosVenta, TipoDocumentoLibre } from "./esquemas.ts";
import { esFechaReal, expandirPlan, type PagoExpandido, type ProblemaDePlan } from "./expandir.ts";

/**
 * Extracción + candado + expansión + decisiones del usuario → lo que se
 * muestra ("esto es lo que entendí") y los renglones propuestos — task 062.
 *
 * Puro: lo llaman el extractor (primera lectura) y la acción "Guardar
 * correcciones" (re-interpreta con lo que el usuario cambió), así que las dos
 * producen exactamente lo mismo para la misma entrada. Ninguna llamada a la
 * base ni al modelo: el contexto (unidades, partidas, contratos) llega ya
 * leído por las puertas.
 */

export const VERSION_INTERPRETACION = 1;

export type UnidadDeContexto = {
  readonly id: string;
  readonly etiqueta: string;
  readonly precioLista: string | null;
  readonly estatus: string;
  readonly clienteId: string | null;
  readonly clienteNombre: string | null;
  readonly fechaVenta: string | null;
};

export type PartidaDeContexto = { readonly id: string; readonly nombre: string; readonly codigo: string };

export type ContratoDeContexto = {
  readonly id: string;
  readonly contratista: string;
  readonly partidaId: string;
  readonly codigo: string | null;
  readonly monto: string;
  readonly businessKey: string;
};

export type Contexto = {
  readonly documentoId: string;
  readonly unidades: readonly UnidadDeContexto[];
  readonly partidas: readonly PartidaDeContexto[];
  readonly contratos: readonly ContratoDeContexto[];
};

export type CampoFicha = "precio_lista" | "cliente" | "fecha_venta" | "estatus";

export type Decisiones = {
  readonly unidadVentaId: string | null;
  readonly partidaId: string | null;
  /** Obra: id del contrato vigente que este reemplaza, o `"nuevo"` para crear otro. */
  readonly contratoExistente: string | null;
  readonly actualizarFicha: readonly CampoFicha[];
  readonly fechasAsignadas: Readonly<Record<string, string>>;
  readonly aceptarDescuadre: boolean;
  /** "Revisé los campos en ámbar": confirma a mano las cifras sin respaldo literal. */
  readonly confirmado: boolean;
};

export const DECISIONES_VACIAS: Decisiones = {
  unidadVentaId: null,
  partidaId: null,
  contratoExistente: null,
  actualizarFicha: [],
  fechasAsignadas: {},
  aceptarDescuadre: false,
  confirmado: false,
};

export type Campo = {
  readonly clave: string;
  readonly etiqueta: string;
  readonly valor: string;
  readonly clase: ClaseDeCifra;
  readonly pagina: number | null;
  readonly cita: string | null;
  /** ¿Aparece literal en el documento? */
  readonly respaldo: boolean;
};

export type CodigoDuda =
  | "cifra_sin_respaldo"
  | "unidad_sin_match"
  | "fecha_por_definir"
  | "plan_no_cuadra"
  | "serie_no_cuadra"
  | "periodicidad_sin_respaldo"
  | "plan_ilegible"
  | "precio_faltante"
  | "unidad_sin_respaldo"
  | "sin_pagos"
  | "partida_por_elegir"
  | "contratista_faltante"
  | "monto_faltante"
  | "contrato_existente"
  | "tipo_sin_aplicacion";

export type Duda = {
  readonly codigo: CodigoDuda;
  readonly mensaje: string;
  /** La resolvió una decisión del usuario; se sigue mostrando, en verde. */
  readonly resuelta: boolean;
  readonly referencia?: string;
};

export type CambioDeFicha = {
  readonly campo: CampoFicha;
  readonly actual: string | null;
  readonly documento: string;
  readonly elegido: boolean;
};

export type RenglonDocumento = {
  readonly fila: number;
  readonly destino: "canonico.plan_pagos" | "canonico.unidades_venta" | "canonico.contratos_obra";
  readonly businessKey: string | null;
  readonly propuesta: Record<string, unknown>;
  readonly crudo: Record<string, unknown>;
};

export type Interpretacion = {
  readonly version: number;
  readonly tipo: TipoDocumentoLibre;
  readonly resumen: string;
  readonly extraccion: Extraccion;
  readonly decisiones: Decisiones;
  readonly campos: readonly Campo[];
  readonly dudas: readonly Duda[];
  readonly unidadVentaId: string | null;
  readonly unidadEtiqueta: string | null;
  readonly plan: { readonly pagos: readonly PagoExpandido[]; readonly total: string } | null;
  readonly cambiosDeFicha: readonly CambioDeFicha[];
  readonly partidaId: string | null;
  readonly candidatosAReemplazar: readonly ContratoDeContexto[];
};

export type Resultado = {
  readonly interpretacion: Interpretacion;
  readonly renglones: readonly RenglonDocumento[];
  /** `true` si no queda ninguna duda abierta: los renglones nacen aprobados. */
  readonly listo: boolean;
};

// -----------------------------------------------------------------------------

/** "PH-02", "ph 2", "PH2" → "PH2": mayúsculas, sin signos y sin ceros a la izquierda. */
export function claveDeEtiqueta(etiqueta: string): string {
  return normalizar(etiqueta)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/(?<![0-9])0+(?=[0-9])/g, "");
}

function tokens(nombre: string): Set<string> {
  return new Set(normalizar(nombre).replace(/[^a-z ]/g, " ").split(" ").filter((t) => t.length > 2));
}

/** Dos nombres de persona que comparten al menos dos palabras (nombre y apellido). */
export function mismaPersona(a: string, b: string): boolean {
  const ta = tokens(a);
  let comunes = 0;
  for (const t of tokens(b)) if (ta.has(t)) comunes += 1;
  return comunes >= 2;
}

function campo(clave: string, etiqueta: string, c: Cifra | null, clase: ClaseDeCifra, indice: IndiceDeCifras): Campo | null {
  if (!c) return null;
  return {
    clave,
    etiqueta,
    valor: c.valor,
    clase,
    pagina: c.pagina,
    cita: c.cita,
    respaldo: respaldada(clase, c.valor, indice),
  };
}

function presentes(...campos: (Campo | null)[]): Campo[] {
  return campos.filter((c): c is Campo => c !== null);
}

const ETIQUETA_CONCEPTO: Record<string, string> = {
  apartado: "Apartado",
  anticipo: "Anticipo",
  mensualidad: "Mensualidades",
  finiquito: "Finiquito",
  escrituracion: "Escrituración",
  otro: "Pago",
};

function camposDeVenta(v: TerminosVenta, indice: IndiceDeCifras): Campo[] {
  const lista: (Campo | null)[] = [
    campo("unidad", "Unidad", v.unidad, "texto", indice),
    ...v.compradores.map((c, i) => campo(`comprador:${i}`, v.compradores.length > 1 ? `Comprador ${i + 1}` : "Comprador", c, "texto", indice)),
    campo("precio", "Precio", v.precio, "monto", indice),
    campo("fechaFirma", "Fecha de firma", v.fechaFirma, "fecha", indice),
  ];
  v.pagos.forEach((p, i) => {
    const nombre = ETIQUETA_CONCEPTO[p.concepto] ?? "Pago";
    lista.push(campo(`pago:${i}:monto`, `${nombre} · monto`, p.monto, "monto", indice));
    lista.push(campo(`pago:${i}:fecha`, `${nombre} · fecha`, p.fecha, "fecha", indice));
  });
  v.series.forEach((s, i) => {
    const nombre = ETIQUETA_CONCEPTO[s.concepto] ?? "Serie";
    lista.push(campo(`serie:${i}:numero`, `${nombre} · número de pagos`, s.numero, "entero", indice));
    lista.push(campo(`serie:${i}:montoCada`, `${nombre} · monto de cada pago`, s.montoCada, "monto", indice));
    lista.push(campo(`serie:${i}:montoTotal`, `${nombre} · monto total`, s.montoTotal, "monto", indice));
    lista.push(campo(`serie:${i}:primerMes`, `${nombre} · primer mes`, s.primerMes, "mes", indice));
    // Task 064: la periodicidad se ve y se corrige como un valor leído más.
    const periodicidad = s.periodicidad ?? "mensual";
    lista.push({
      clave: `serie:${i}:periodicidad`,
      etiqueta: `${nombre} · periodicidad`,
      valor: periodicidad,
      clase: "texto",
      pagina: s.numero.pagina,
      cita: null,
      respaldo: periodicidadRespaldada(periodicidad, indice),
    });
  });
  return presentes(...lista);
}

/** Lo que se menciona en plural, para los mensajes. */
const PLURAL_PERIODICIDAD: Record<string, string> = {
  mensual: "mensuales",
  bimestral: "bimestrales",
  trimestral: "trimestrales",
  cuatrimestral: "cuatrimestrales",
  semestral: "semestrales",
  anual: "anuales",
};

/**
 * "Anual" no cuenta como señal en contra de una serie mensual: "tasa anual"
 * o "interés anual" aparecen en casi cualquier contrato. Las demás sí.
 */
const SENALES_EN_CONTRA = ["bimestral", "trimestral", "cuatrimestral", "semestral"] as const;

function periodicidadRespaldada(periodicidad: string, indice: IndiceDeCifras): boolean {
  const enTexto = periodicidadesDelTexto(indice.plano);
  if (periodicidad === "mensual") return !SENALES_EN_CONTRA.some((p) => enTexto.has(p));
  return enTexto.has(periodicidad);
}

/**
 * Candado de periodicidad — task 064, en las dos direcciones. La inversa
 * (el texto dice "trimestral", el modelo dijo "mensual") es la que habría
 * atrapado el contrato de Águilas del demo del 13-nov.
 */
function dudasDePeriodicidad(v: TerminosVenta, indice: IndiceDeCifras, confirmado: boolean): Duda[] {
  const enTexto = periodicidadesDelTexto(indice.plano);
  return v.series.flatMap((s, i): Duda[] => {
    const periodicidad = s.periodicidad ?? "mensual";
    const nombre = ETIQUETA_CONCEPTO[s.concepto] ?? "Serie";
    const referencia = `serie:${i}:periodicidad`;
    if (periodicidad !== "mensual" && !enTexto.has(periodicidad)) {
      return [{
        codigo: "periodicidad_sin_respaldo",
        mensaje: `${nombre}: se leyeron pagos ${PLURAL_PERIODICIDAD[periodicidad]}, pero el documento no lo dice así. Revisa la periodicidad.`,
        resuelta: confirmado,
        referencia,
      }];
    }
    if (periodicidad === "mensual") {
      const otras = SENALES_EN_CONTRA.filter((p) => enTexto.has(p));
      if (otras.length > 0) {
        return [{
          codigo: "periodicidad_sin_respaldo",
          mensaje: `${nombre}: se leyeron como mensuales, pero el documento habla de pagos ${otras.map((p) => PLURAL_PERIODICIDAD[p]).join(" o ")}. Revisa la periodicidad.`,
          resuelta: confirmado,
          referencia,
        }];
      }
    }
    return [];
  });
}

function camposDeObra(o: TerminosObra, indice: IndiceDeCifras): Campo[] {
  return presentes(
    campo("contratista", "Contratista", o.contratista, "texto", indice),
    campo("objeto", "Objeto", o.objeto, "texto", indice),
    campo("codigo", "Folio o número de contrato", o.codigo, "texto", indice),
    campo("monto", "Monto contratado", o.monto, "monto", indice),
    campo("anticipoPct", "Anticipo (%)", o.anticipoPct, "porcentaje", indice),
    campo("retencionPct", "Retención o fondo de garantía (%)", o.retencionPct, "porcentaje", indice),
    campo("fechaFirma", "Fecha de firma", o.fechaFirma, "fecha", indice),
    campo("fechaInicio", "Inicio", o.fechaInicio, "fecha", indice),
    campo("fechaFin", "Terminación pactada", o.fechaFin, "fecha", indice),
  );
}

/**
 * Los nombres, el objeto y el folio no se exigen literales: el modelo puede
 * normalizar mayúsculas o un salto de línea. Las cifras sí.
 */
function dudasDeRespaldo(campos: readonly Campo[], confirmado: boolean): Duda[] {
  return campos
    .filter((c) => !c.respaldo && c.clase !== "texto")
    .map((c) => ({
      codigo: "cifra_sin_respaldo" as const,
      mensaje: `${c.etiqueta}: "${c.valor}" no aparece tal cual en el documento. Revísalo contra el original.`,
      resuelta: confirmado,
      referencia: c.clave,
    }));
}

function dudaDeProblema(p: ProblemaDePlan, d: Decisiones): Duda {
  switch (p.tipo) {
    case "fecha_por_definir":
      return {
        codigo: "fecha_por_definir",
        mensaje: `Un pago no tiene fecha en el documento${p.evento ? ` (va atado a: ${p.evento})` : ""}. Ponle la fecha programada.`,
        resuelta: false,
        referencia: p.origen,
      };
    case "plan_no_cuadra":
      return {
        codigo: "plan_no_cuadra",
        mensaje: `Los pagos suman $${p.total} y el precio del contrato es $${p.precio} (diferencia $${p.diferencia}).`,
        resuelta: d.aceptarDescuadre,
      };
    case "serie_no_cuadra":
      return {
        codigo: "serie_no_cuadra",
        mensaje: `${p.numero} pagos de $${p.montoCada} dan $${p.producto}, pero el documento dice $${p.montoTotal}.`,
        resuelta: d.aceptarDescuadre,
      };
    case "sin_pagos":
      return { codigo: "sin_pagos", mensaje: "No se encontró ningún pago en el documento.", resuelta: false };
    default:
      return {
        codigo: "plan_ilegible",
        mensaje: "Una parte del esquema de pagos no se pudo leer (monto, número de pagos o mes). Corrígela a mano.",
        resuelta: false,
      };
  }
}

function resolverUnidad(v: TerminosVenta, ctx: Contexto, d: Decisiones): UnidadDeContexto | null {
  if (d.unidadVentaId) return ctx.unidades.find((u) => u.id === d.unidadVentaId) ?? null;
  if (!v.unidad) return null;
  const clave = claveDeEtiqueta(v.unidad.valor);
  const candidatas = ctx.unidades.filter((u) => claveDeEtiqueta(u.etiqueta) === clave);
  return candidatas.length === 1 ? candidatas[0]! : null;
}

function interpretarVenta(
  base: Pick<Interpretacion, "version" | "tipo" | "resumen" | "extraccion" | "decisiones">,
  v: TerminosVenta,
  ctx: Contexto,
  indice: IndiceDeCifras,
): Resultado {
  const d = base.decisiones;
  const campos = camposDeVenta(v, indice);
  const dudas: Duda[] = [...dudasDeRespaldo(campos, d.confirmado), ...dudasDePeriodicidad(v, indice, d.confirmado)];
  const unidad = resolverUnidad(v, ctx, d);
  if (!unidad) {
    dudas.unshift({
      codigo: "unidad_sin_match",
      mensaje: v.unidad
        ? `La unidad "${v.unidad.valor}" no coincide con ninguna del proyecto. Elige cuál es.`
        : "El documento no dice a qué unidad corresponde. Elige cuál es.",
      resuelta: false,
    });
  }

  // Review del 062: la unidad tiene que estar en el documento. Si el OCR leyó
  // "PH-3" donde decía "PH-2", el match único abriría el plan de la unidad
  // equivocada (y cerraría el suyo).
  if (unidad && !d.unidadVentaId && v.unidad) {
    const enTexto =
      respaldada("texto", v.unidad.valor, indice) ||
      indice.plano.includes(claveDeEtiqueta(unidad.etiqueta).toLowerCase());
    if (!enTexto) {
      dudas.unshift({
        codigo: "unidad_sin_respaldo",
        mensaje: `La unidad "${v.unidad.valor}" no aparece tal cual en el documento. Confirma que es ${unidad.etiqueta} o elige otra.`,
        resuelta: d.confirmado,
      });
    }
  }
  // Sin precio no hay contra qué cuadrar el plan: se dice.
  if (!v.precio) {
    dudas.push({
      codigo: "precio_faltante",
      mensaje: "El documento no trae el precio total, así que no se puede comprobar que los pagos lo sumen.",
      resuelta: d.aceptarDescuadre,
    });
  }

  const plan = expandirPlan(v, d.fechasAsignadas);
  dudas.push(...plan.problemas.map((p) => dudaDeProblema(p, d)));

  const comprador = v.compradores[0]?.valor ?? null;
  const clienteDeLaUnidad =
    unidad?.clienteId && unidad.clienteNombre && (!comprador || mismaPersona(comprador, unidad.clienteNombre))
      ? unidad.clienteId
      : null;

  const cambiosDeFicha: CambioDeFicha[] = [];
  if (unidad) {
    const elegido = (c: CampoFicha) => d.actualizarFicha.includes(c);
    // `precio_lista` es numeric(18,6): "702250.000000" → "702250.00" para comparar en centavos.
    const precioActual = unidad.precioLista ? centavosDe(unidad.precioLista.replace(/(\.\d{2})\d*$/, "$1")) : null;
    if (v.precio && centavosDe(v.precio.valor) !== null && centavosDe(v.precio.valor) !== precioActual) {
      cambiosDeFicha.push({ campo: "precio_lista", actual: unidad.precioLista, documento: v.precio.valor, elegido: elegido("precio_lista") });
    }
    if (comprador && !clienteDeLaUnidad) {
      cambiosDeFicha.push({ campo: "cliente", actual: unidad.clienteNombre, documento: comprador, elegido: elegido("cliente") });
    }
    if (v.fechaFirma && esFechaReal(v.fechaFirma.valor) && v.fechaFirma.valor !== unidad.fechaVenta) {
      cambiosDeFicha.push({ campo: "fecha_venta", actual: unidad.fechaVenta, documento: v.fechaFirma.valor, elegido: elegido("fecha_venta") });
    }
    // Decisión explícita (task 066): un contrato leído para una unidad `aportada`
    // (permuta) NO la cambia a `vendida`. Una aportada no está a la venta ni es
    // cobrable; promoverla a vendida le daría un por_cobrar que nunca existirá.
    // Si el contrato es de verdad una venta, el cambio de estatus lo hace una
    // persona desde la ficha. No hay un código de duda para esto (agregar uno
    // obliga a tocar la pantalla de revisión), así que simplemente no se propone.
    if (!["vendida", "escriturada", "finiquitada", "aportada"].includes(unidad.estatus)) {
      cambiosDeFicha.push({ campo: "estatus", actual: unidad.estatus, documento: "vendida", elegido: elegido("estatus") });
    }
  }

  const abiertas = dudas.filter((x) => !x.resuelta);
  const renglones: RenglonDocumento[] = [];
  const todasConFecha = plan.pagos.every((p) => p.fecha !== null);
  if (unidad && todasConFecha && plan.pagos.length > 0) {
    for (const p of plan.pagos) {
      renglones.push({
        fila: p.numero,
        destino: "canonico.plan_pagos",
        businessKey: `plan:${unidad.etiqueta}:${p.numero}`,
        propuesta: {
          unidadVentaId: unidad.id,
          clienteId: clienteDeLaUnidad,
          clienteNombre: clienteDeLaUnidad ? null : comprador,
          concepto: p.concepto,
          numeroPago: p.numero,
          monto: p.monto,
          fechaProgramada: p.fecha,
          pagina: p.pagina,
        },
        crudo: { origen: p.origen },
      });
    }
    const cambios: Record<string, string> = {};
    for (const c of cambiosDeFicha.filter((x) => x.elegido)) {
      if (c.campo === "precio_lista") cambios.precio_lista = c.documento;
      if (c.campo === "cliente") cambios.cliente_nombre = c.documento;
      if (c.campo === "fecha_venta") cambios.fecha_venta = c.documento;
      if (c.campo === "estatus") cambios.estatus = "vendida";
    }
    if (Object.keys(cambios).length > 0) {
      renglones.push({
        fila: 10_000,
        destino: "canonico.unidades_venta",
        businessKey: null,
        propuesta: { unidadVentaId: unidad.id, cambios },
        crudo: { origen: "ficha" },
      });
    }
  }

  return {
    interpretacion: {
      ...base,
      campos,
      dudas,
      unidadVentaId: unidad?.id ?? null,
      unidadEtiqueta: unidad?.etiqueta ?? null,
      plan: { pagos: plan.pagos, total: plan.total },
      cambiosDeFicha,
      partidaId: null,
      candidatosAReemplazar: [],
    },
    renglones,
    listo: abiertas.length === 0 && renglones.length > 0,
  };
}

const PORCENTAJE = /^\d{1,3}(\.\d{1,2})?$/;

function interpretarObra(
  base: Pick<Interpretacion, "version" | "tipo" | "resumen" | "extraccion" | "decisiones">,
  o: TerminosObra,
  ctx: Contexto,
  indice: IndiceDeCifras,
): Resultado {
  const d = base.decisiones;
  const campos = camposDeObra(o, indice);
  const dudas: Duda[] = dudasDeRespaldo(campos, d.confirmado);

  const sugerida = o.partidaSugerida ? normalizar(o.partidaSugerida) : null;
  const partida =
    ctx.partidas.find((p) => p.id === d.partidaId) ??
    (sugerida ? ctx.partidas.find((p) => normalizar(p.nombre) === sugerida) : undefined) ??
    null;
  if (!partida) {
    dudas.unshift({
      codigo: "partida_por_elegir",
      mensaje: `Elige la partida del presupuesto${o.partidaSugerida ? ` (el agente sugiere "${o.partidaSugerida}")` : ""}.`,
      resuelta: false,
    });
  }
  const contratista = o.contratista?.valor ?? null;
  if (!contratista) {
    dudas.push({ codigo: "contratista_faltante", mensaje: "No se encontró el contratista. Escríbelo.", resuelta: false });
  }
  const monto = o.monto ? centavosDe(o.monto.valor) : null;
  if (monto === null) {
    dudas.push({ codigo: "monto_faltante", mensaje: "No se encontró el monto contratado (o no se pudo leer). Escríbelo.", resuelta: false });
  }

  const candidatos = contratista
    ? ctx.contratos.filter((c) => normalizar(c.contratista) === normalizar(contratista) && (!partida || c.partidaId === partida.id))
    : [];
  const reemplaza = candidatos.find((c) => c.id === d.contratoExistente) ?? null;
  if (candidatos.length > 0) {
    dudas.push({
      codigo: "contrato_existente",
      mensaje: `Ya hay ${candidatos.length === 1 ? "un contrato vigente" : `${candidatos.length} contratos vigentes`} con ${contratista}${partida ? ` en ${partida.nombre}` : ""}. Elige si este lo reemplaza o es otro contrato.`,
      resuelta: reemplaza !== null || d.contratoExistente === "nuevo",
    });
  }

  const abiertas = dudas.filter((x) => !x.resuelta);
  const renglones: RenglonDocumento[] = [];
  if (partida && contratista && monto !== null) {
    const pct = (c: Cifra | null) => (c && PORCENTAJE.test(c.valor) ? c.valor : null);
    const fecha = (c: Cifra | null) => (c && esFechaReal(c.valor) ? c.valor : null);
    renglones.push({
      fila: 1,
      destino: "canonico.contratos_obra",
      businessKey: reemplaza?.businessKey ?? `contrato:doc:${ctx.documentoId}`,
      propuesta: {
        partidaId: partida.id,
        contratistaNombre: contratista,
        codigo: o.codigo?.valor ?? null,
        descripcion: o.objeto?.valor ?? null,
        montoContratado: o.monto!.valor,
        anticipoPct: pct(o.anticipoPct),
        retencionPct: pct(o.retencionPct),
        fechaFirma: fecha(o.fechaFirma),
        fechaInicio: fecha(o.fechaInicio),
        fechaFinPactada: fecha(o.fechaFin),
        reemplazaA: reemplaza?.id ?? null,
        pagina: o.monto!.pagina,
      },
      crudo: { origen: "contrato" },
    });
  }

  return {
    interpretacion: {
      ...base,
      campos,
      dudas,
      unidadVentaId: null,
      unidadEtiqueta: null,
      plan: null,
      cambiosDeFicha: [],
      partidaId: partida?.id ?? null,
      candidatosAReemplazar: candidatos,
    },
    renglones,
    listo: abiertas.length === 0 && renglones.length > 0,
  };
}

export function interpretar(
  extraccion: Extraccion,
  indice: IndiceDeCifras,
  ctx: Contexto,
  decisiones: Decisiones = DECISIONES_VACIAS,
): Resultado {
  const base = {
    version: VERSION_INTERPRETACION,
    tipo: extraccion.tipo,
    resumen: extraccion.resumen,
    extraccion,
    decisiones,
  };
  if (extraccion.tipo === "venta" && extraccion.venta) return interpretarVenta(base, extraccion.venta, ctx, indice);
  if (extraccion.tipo === "obra" && extraccion.obra) return interpretarObra(base, extraccion.obra, ctx, indice);

  const mensaje =
    extraccion.tipo === "terreno"
      ? "Es un documento de terreno. Su aplicación a la base todavía no está habilitada (se habilita con el primer term sheet real). Queda guardado; puedes descartar esta lectura."
      : "No parece un contrato de venta ni de obra. No hay nada que aplicar; puedes descartar esta lectura.";
  return {
    interpretacion: {
      ...base,
      campos: [],
      dudas: [{ codigo: "tipo_sin_aplicacion", mensaje, resuelta: false }],
      unidadVentaId: null,
      unidadEtiqueta: null,
      plan: null,
      cambiosDeFicha: [],
      partidaId: null,
      candidatosAReemplazar: [],
    },
    renglones: [],
    listo: false,
  };
}
