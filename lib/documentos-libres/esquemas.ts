/**
 * Lo que el modelo devuelve al leer un documento, y su validación — task 062 §3.2.
 *
 * Sin librería de validación, igual que `lib/ingesta/edicion-renglon.ts`
 * (este repo no usa ninguna): funciones explícitas. La salida del modelo es
 * dato externo y se trata como `unknown` hasta que pasa por aquí.
 *
 * Regla 1 del proyecto: el modelo **transcribe**, no calcula. Por eso cada
 * cifra viaja como `Cifra` (valor + página + cita) y por eso los esquemas no
 * tienen un solo campo que sea resultado de una operación: "24 pagos de
 * $350,625" llega como `numero` y `montoCada`, y el calendario lo arma
 * `expandir.ts`.
 */

export const CONCEPTOS_PLAN = ["apartado", "anticipo", "mensualidad", "finiquito", "escrituracion", "otro"] as const;
export type ConceptoPlan = (typeof CONCEPTOS_PLAN)[number];

export const EVENTOS = ["firma", "entrega", "escritura", "otro"] as const;
export type Evento = (typeof EVENTOS)[number];

export const REGLAS_DE_DIA = ["ultimo_habil", "ultimo", "fijo"] as const;
export type ReglaDeDia = (typeof REGLAS_DE_DIA)[number];

/**
 * Cada cuánto se repite una serie — task 064. "Ocho pagos trimestrales" de
 * Águilas salían como mensualidades porque la serie no tenía dónde guardarlo.
 */
export const PERIODICIDADES = ["mensual", "bimestral", "trimestral", "cuatrimestral", "semestral", "anual"] as const;
export type Periodicidad = (typeof PERIODICIDADES)[number];

export const MESES_DE_PERIODICIDAD: Readonly<Record<Periodicidad, number>> = {
  mensual: 1,
  bimestral: 2,
  trimestral: 3,
  cuatrimestral: 4,
  semestral: 6,
  anual: 12,
};

/** Meses entre pagos; una serie guardada antes del 064 no trae el campo y es mensual. */
export function mesesEntrePagos(serie: { readonly periodicidad?: Periodicidad }): number {
  return MESES_DE_PERIODICIDAD[serie.periodicidad ?? "mensual"] ?? 1;
}

export const TIPOS_DOCUMENTO_LIBRE = ["venta", "obra", "terreno", "otro"] as const;
export type TipoDocumentoLibre = (typeof TIPOS_DOCUMENTO_LIBRE)[number];

/**
 * Un valor leído del documento. `valor` normalizado: monto `"1275000.00"`,
 * porcentaje `"15"`, entero `"24"`, fecha `"2025-12-01"`, mes `"2025-12"`,
 * texto tal cual. `cita` es el fragmento literal de donde salió.
 */
export type Cifra = {
  readonly valor: string;
  readonly pagina: number | null;
  readonly cita: string | null;
};

export type PagoUnico = {
  readonly concepto: ConceptoPlan;
  readonly monto: Cifra;
  /** Fecha literal del documento, si la trae. */
  readonly fecha: Cifra | null;
  /** Si no trae fecha: a qué evento está atado ("a la firma", "contra escrituración"). */
  readonly evento: Evento | null;
};

export type Serie = {
  readonly concepto: ConceptoPlan;
  readonly numero: Cifra;
  readonly montoCada: Cifra | null;
  readonly montoTotal: Cifra | null;
  /** `AAAA-MM` del primer pago. */
  readonly primerMes: Cifra;
  readonly dia: ReglaDeDia;
  readonly diaFijo: number | null;
  /** Task 064. Opcional: las corridas leídas antes no lo traen y son mensuales. */
  readonly periodicidad?: Periodicidad;
};

export type TerminosVenta = {
  readonly unidad: Cifra | null;
  readonly compradores: readonly Cifra[];
  readonly precio: Cifra | null;
  readonly fechaFirma: Cifra | null;
  readonly pagos: readonly PagoUnico[];
  readonly series: readonly Serie[];
};

export type TerminosObra = {
  readonly contratista: Cifra | null;
  readonly objeto: Cifra | null;
  readonly codigo: Cifra | null;
  readonly monto: Cifra | null;
  readonly anticipoPct: Cifra | null;
  readonly retencionPct: Cifra | null;
  readonly fechaFirma: Cifra | null;
  readonly fechaInicio: Cifra | null;
  readonly fechaFin: Cifra | null;
  /** Nombre de partida del catálogo que el modelo sugiere; el usuario confirma. */
  readonly partidaSugerida: string | null;
};

export type Extraccion = {
  readonly tipo: TipoDocumentoLibre;
  readonly resumen: string;
  readonly venta: TerminosVenta | null;
  readonly obra: TerminosObra | null;
};

// -----------------------------------------------------------------------------
// Validación
// -----------------------------------------------------------------------------

export class ExtraccionInvalida extends Error {}

type Objeto = Record<string, unknown>;

function objeto(valor: unknown, donde: string): Objeto {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) {
    throw new ExtraccionInvalida(`${donde}: se esperaba un objeto.`);
  }
  return valor as Objeto;
}

function textoOpcional(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const t = valor.trim();
  return t === "" ? null : t;
}

function enumerado<T extends string>(valor: unknown, opciones: readonly T[], porOmision: T): T {
  return typeof valor === "string" && (opciones as readonly string[]).includes(valor) ? (valor as T) : porOmision;
}

/** `null` si no trae valor: un campo vacío es "no lo dice", no un error. */
export function cifra(valor: unknown): Cifra | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== "object" || Array.isArray(valor)) return null;
  const o = valor as Objeto;
  const v = typeof o.valor === "number" ? String(o.valor) : textoOpcional(o.valor);
  if (v === null) return null;
  const pagina = typeof o.pagina === "number" && Number.isInteger(o.pagina) && o.pagina >= 1 ? o.pagina : null;
  return { valor: v, pagina, cita: textoOpcional(o.cita) };
}

function lista(valor: unknown): unknown[] {
  return Array.isArray(valor) ? valor : [];
}

function pagoUnico(valor: unknown): PagoUnico | null {
  if (!valor || typeof valor !== "object") return null;
  const o = valor as Objeto;
  const monto = cifra(o.monto);
  if (!monto) return null;
  const fecha = cifra(o.fecha);
  return {
    concepto: enumerado(o.concepto, CONCEPTOS_PLAN, "otro"),
    monto,
    fecha,
    evento: fecha || typeof o.evento !== "string" || o.evento === "ninguno" ? null : enumerado(o.evento, EVENTOS, "otro"),
  };
}

function serie(valor: unknown): Serie | null {
  if (!valor || typeof valor !== "object") return null;
  const o = valor as Objeto;
  const numero = cifra(o.numero);
  const primerMes = cifra(o.primerMes);
  if (!numero || !primerMes) return null;
  const diaFijo = typeof o.diaFijo === "number" && Number.isInteger(o.diaFijo) && o.diaFijo >= 1 && o.diaFijo <= 31
    ? o.diaFijo
    : null;
  const dia = enumerado(o.dia, REGLAS_DE_DIA, "ultimo");
  return {
    concepto: enumerado(o.concepto, CONCEPTOS_PLAN, "mensualidad"),
    numero,
    montoCada: cifra(o.montoCada),
    montoTotal: cifra(o.montoTotal),
    primerMes,
    dia: dia === "fijo" && diaFijo === null ? "ultimo" : dia,
    diaFijo: dia === "fijo" ? diaFijo : null,
    periodicidad: enumerado(o.periodicidad, PERIODICIDADES, "mensual"),
  };
}

function terminosVenta(valor: unknown): TerminosVenta | null {
  if (!valor || typeof valor !== "object") return null;
  const o = valor as Objeto;
  return {
    unidad: cifra(o.unidad),
    compradores: lista(o.compradores).map(cifra).filter((c): c is Cifra => c !== null),
    precio: cifra(o.precio),
    fechaFirma: cifra(o.fechaFirma),
    pagos: lista(o.pagos).map(pagoUnico).filter((p): p is PagoUnico => p !== null),
    series: lista(o.series).map(serie).filter((s): s is Serie => s !== null),
  };
}

function terminosObra(valor: unknown): TerminosObra | null {
  if (!valor || typeof valor !== "object") return null;
  const o = valor as Objeto;
  return {
    contratista: cifra(o.contratista),
    objeto: cifra(o.objeto),
    codigo: cifra(o.codigo),
    monto: cifra(o.monto),
    anticipoPct: cifra(o.anticipoPct),
    retencionPct: cifra(o.retencionPct),
    fechaFirma: cifra(o.fechaFirma),
    fechaInicio: cifra(o.fechaInicio),
    fechaFin: cifra(o.fechaFin),
    partidaSugerida: textoOpcional(o.partidaSugerida),
  };
}

/** De la respuesta cruda del modelo a una `Extraccion`, o `ExtraccionInvalida`. */
export function validarExtraccion(crudo: unknown): Extraccion {
  const o = objeto(crudo, "respuesta");
  const tipo = enumerado(o.tipo, TIPOS_DOCUMENTO_LIBRE, "otro");
  const resumen = textoOpcional(o.resumen) ?? "";
  return {
    tipo,
    resumen: resumen.slice(0, 1200),
    venta: tipo === "venta" ? terminosVenta(o.venta) : null,
    obra: tipo === "obra" ? terminosObra(o.obra) : null,
  };
}

// -----------------------------------------------------------------------------
// El esquema JSON que se le pide al modelo (response_format)
// -----------------------------------------------------------------------------

/**
 * Sin campos opcionales ni uniones: el modo estricto de Anthropic acepta
 * hasta 16 parámetros con `anyOf`/`type: [x, "null"]` (probado el
 * 28-oct-2026; este esquema tenía 61). Lo ausente se manda vacío —`valor: ""`,
 * `pagina: 0`, `cita: ""`, `evento: "ninguno"`, `diaFijo: 0`— y
 * `validarExtraccion()` lo lee como "el documento no lo dice". `venta` y
 * `obra` van siempre; solo cuenta la del `tipo`.
 */
const CIFRA_JSON = {
  type: "object",
  additionalProperties: false,
  required: ["valor", "pagina", "cita"],
  properties: {
    valor: { type: "string" },
    pagina: { type: "integer" },
    cita: { type: "string" },
  },
} as const;

export const ESQUEMA_JSON_EXTRACCION = {
  type: "object",
  additionalProperties: false,
  required: ["tipo", "resumen", "venta", "obra"],
  properties: {
    tipo: { type: "string", enum: TIPOS_DOCUMENTO_LIBRE },
    resumen: { type: "string" },
    venta: {
      type: "object",
      additionalProperties: false,
      required: ["unidad", "compradores", "precio", "fechaFirma", "pagos", "series"],
      properties: {
        unidad: CIFRA_JSON,
        compradores: { type: "array", items: CIFRA_JSON },
        precio: CIFRA_JSON,
        fechaFirma: CIFRA_JSON,
        pagos: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["concepto", "monto", "fecha", "evento"],
            properties: {
              concepto: { type: "string", enum: CONCEPTOS_PLAN },
              monto: CIFRA_JSON,
              fecha: CIFRA_JSON,
              evento: { type: "string", enum: [...EVENTOS, "ninguno"] },
            },
          },
        },
        series: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["concepto", "numero", "montoCada", "montoTotal", "primerMes", "dia", "diaFijo", "periodicidad"],
            properties: {
              concepto: { type: "string", enum: CONCEPTOS_PLAN },
              numero: CIFRA_JSON,
              montoCada: CIFRA_JSON,
              montoTotal: CIFRA_JSON,
              primerMes: CIFRA_JSON,
              dia: { type: "string", enum: REGLAS_DE_DIA },
              diaFijo: { type: "integer" },
              periodicidad: { type: "string", enum: PERIODICIDADES },
            },
          },
        },
      },
    },
    obra: {
      type: "object",
      additionalProperties: false,
      required: [
        "contratista", "objeto", "codigo", "monto", "anticipoPct", "retencionPct",
        "fechaFirma", "fechaInicio", "fechaFin", "partidaSugerida",
      ],
      properties: {
        contratista: CIFRA_JSON,
        objeto: CIFRA_JSON,
        codigo: CIFRA_JSON,
        monto: CIFRA_JSON,
        anticipoPct: CIFRA_JSON,
        retencionPct: CIFRA_JSON,
        fechaFirma: CIFRA_JSON,
        fechaInicio: CIFRA_JSON,
        fechaFin: CIFRA_JSON,
        partidaSugerida: { type: "string" },
      },
    },
  },
} as const;
