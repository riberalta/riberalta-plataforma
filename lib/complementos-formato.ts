/**
 * Formato y validación del JSON de complementos — separado del sembrador para
 * poder probarlo sin base (`lib/pruebas-onboarding-rd71.ts`). Lo lee
 * `lib/sembrar-complementos-desde-json.ts`.
 */

// Ampliado en la task 066 (Rubén Darío 71): todos los estatus de venta (incluida
// `aportada`), precio de lista nulo, todos los conceptos del plan y, en el
// presupuesto, la `naturaleza` con la que se crea una partida que aún no está
// en el catálogo. Los archivos de Águilas siguen siendo válidos tal cual.
export const ESTATUS = ["disponible", "apartada", "vendida", "escriturada", "finiquitada", "cancelada", "aportada"] as const;
const CONCEPTOS = ["apartado", "anticipo", "mensualidad", "finiquito", "escrituracion", "otro", "saldo_inicial"] as const;
const NATURALEZAS = ["terreno", "costo_duro", "costo_blando", "comercializacion", "financiamiento", "operacion", "otro"] as const;
// Solo lo que aún no se vende puede no tener precio de lista.
const SIN_PRECIO = ["disponible", "apartada"];
// Estatus que no exigen comprador (antes de la 066 solo `disponible`; se amplió
// únicamente `apartada`: puede estar apartada sin que el tablero nombre al apartante).
const SIN_COMPRADOR = ["disponible", "apartada"];

// Pagos recibidos (fase 3 de la 066): `especie` y `permuta` no son caja (migración 050).
const FORMAS_DE_PAGO = ["efectivo", "transferencia", "cheque", "tarjeta", "otro", "especie", "permuta"] as const;

export type Archivo = {
  organizacion_slug: string;
  proyecto_slug: string;
  /** Valor del check de `origen` de todo lo que escribe el archivo. Por omisión `excel` (Águilas). */
  origen?: "excel" | "reconstruido";
  /** El archivo de origen (hash), para registrarlo en `ingesta.documentos`. Opcional. */
  documento?: { nombre_archivo: string; hash_sha256: string; bytes: number };
  unidades: {
    etiqueta: string;
    precio_lista: string | null;
    estatus: (typeof ESTATUS)[number];
    canal: "propia" | "broker" | null;
    cliente: string | null;
    fecha_venta: string | null;
    nota_legal: string | null;
    fuente_ref: Record<string, unknown>;
  }[];
  presupuesto: {
    partida: string;
    monto: string;
    naturaleza?: (typeof NATURALEZAS)[number];
    fuente_ref: Record<string, unknown>;
  }[];
  plan_pagos: {
    etiqueta: string;
    numero_pago: number;
    concepto: (typeof CONCEPTOS)[number];
    monto: string;
    fecha_programada: string;
    fuente_ref: Record<string, unknown>;
  }[];
  /** Opcional: los archivos de Águilas no lo traen (sus pagos entran por la ingesta del Modelo). */
  pagos_recibidos?: {
    etiqueta: string;
    concepto: (typeof CONCEPTOS)[number];
    /** Con signo: una devolución es un pago negativo. */
    monto: string;
    fecha_recibido: string;
    forma_pago: (typeof FORMAS_DE_PAGO)[number];
    nota: string | null;
    /** Ordinal entre renglones idénticos; entra en la business_key. */
    numero: number;
    /** Si el pago lleva el comprador actual de la unidad (el tablero no dice quién pagó). */
    atribuir_cliente: boolean;
    fuente_ref: Record<string, unknown>;
  }[];
};

const DECIMAL = /^-?\d+(\.\d{1,2})?$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export function exigir(condicion: boolean, mensaje: string): asserts condicion {
  if (!condicion) throw new Error(`JSON de complementos inválido: ${mensaje}`);
}

export function validar(crudo: unknown): Archivo {
  const a = crudo as Archivo;
  exigir(typeof a?.organizacion_slug === "string" && typeof a.proyecto_slug === "string", "slugs");
  exigir(Array.isArray(a.unidades) && Array.isArray(a.presupuesto) && Array.isArray(a.plan_pagos), "secciones");
  a.unidades.forEach((u, i) => {
    exigir(u.precio_lista === null || DECIMAL.test(u.precio_lista), `unidades[${i}].precio_lista`);
    exigir(ESTATUS.includes(u.estatus), `unidades[${i}].estatus`);
    exigir(u.fecha_venta === null || FECHA.test(u.fecha_venta), `unidades[${i}].fecha_venta`);
    exigir(SIN_COMPRADOR.includes(u.estatus) || u.cliente !== null, `unidades[${i}] con estatus "${u.estatus}" sin comprador`);
    exigir(
      u.precio_lista !== null || SIN_PRECIO.includes(u.estatus),
      `unidades[${i}] con estatus "${u.estatus}" no puede tener precio_lista nulo (solo ${SIN_PRECIO.join(" o ")})`,
    );
  });
  a.presupuesto.forEach((p, i) => {
    exigir(DECIMAL.test(p.monto) && !!p.partida, `presupuesto[${i}]`);
    exigir(p.naturaleza === undefined || NATURALEZAS.includes(p.naturaleza), `presupuesto[${i}].naturaleza`);
  });
  a.plan_pagos.forEach((p, i) => {
    exigir(DECIMAL.test(p.monto) && FECHA.test(p.fecha_programada) && Number(p.monto) > 0, `plan_pagos[${i}]`);
    exigir(CONCEPTOS.includes(p.concepto), `plan_pagos[${i}].concepto`);
  });
  exigir(a.origen === undefined || a.origen === "excel" || a.origen === "reconstruido", "origen");
  if (a.documento !== undefined) {
    exigir(
      typeof a.documento.nombre_archivo === "string" && /^[0-9a-f]{64}$/.test(a.documento.hash_sha256) && Number.isInteger(a.documento.bytes),
      "documento",
    );
  }
  if (a.pagos_recibidos !== undefined) {
    exigir(Array.isArray(a.pagos_recibidos), "pagos_recibidos");
    const llaves = new Set<string>();
    a.pagos_recibidos.forEach((p, i) => {
      exigir(typeof p.etiqueta === "string" && p.etiqueta !== "", `pagos_recibidos[${i}].etiqueta`);
      exigir(DECIMAL.test(p.monto) && Number(p.monto) !== 0, `pagos_recibidos[${i}].monto`);
      exigir(FECHA.test(p.fecha_recibido), `pagos_recibidos[${i}].fecha_recibido`);
      exigir(CONCEPTOS.includes(p.concepto), `pagos_recibidos[${i}].concepto`);
      exigir(FORMAS_DE_PAGO.includes(p.forma_pago), `pagos_recibidos[${i}].forma_pago`);
      exigir(Number.isInteger(p.numero) && p.numero >= 1, `pagos_recibidos[${i}].numero`);
      exigir(typeof p.atribuir_cliente === "boolean", `pagos_recibidos[${i}].atribuir_cliente`);
      exigir(typeof p.fuente_ref === "object" && p.fuente_ref !== null, `pagos_recibidos[${i}].fuente_ref`);
      const llave = llaveDePago(p);
      exigir(!llaves.has(llave), `pagos_recibidos[${i}] repite la llave ${llave}`);
      llaves.add(llave);
    });
  }
  return a;
}

/** La business_key de un pago del archivo: no depende del orden de los renglones. */
export function llaveDePago(p: { etiqueta: string; fecha_recibido: string; monto: string; concepto: string; numero: number }): string {
  return `pago:${p.etiqueta}:${p.fecha_recibido}:${p.monto}:${p.concepto}:${p.numero}`;
}

/** Una partida que ya está en el catálogo no se reclasifica en silencio. */
export function exigirNaturalezaCompatible(partida: string, existente: string, pedida: string | undefined): void {
  exigir(
    pedida === undefined || pedida === existente,
    `la partida "${partida}" ya existe con naturaleza "${existente}" y el archivo dice "${pedida}"`,
  );
}

// ---------------------------------------------------------------------------
// Piezas puras del sembrador (probadas sin base en `lib/pruebas-onboarding-rd71.ts`)
// ---------------------------------------------------------------------------

type PagoDelArchivo = NonNullable<Archivo["pagos_recibidos"]>[number];

/**
 * El `cliente_id` de un pago: el comprador actual de su unidad, solo si el
 * archivo lo atribuye (`atribuir_cliente`). El tablero no dice quién pagó, así
 * que no se inventa: una unidad con devolución (venta cancelada) deja a todos
 * sus pagos sin cliente. Regla 3.
 */
export function clienteDelPago(pago: Pick<PagoDelArchivo, "atribuir_cliente">, clienteDeLaUnidad: string | null): string | null {
  return pago.atribuir_cliente ? clienteDeLaUnidad : null;
}

/**
 * Compara las llaves de los pagos que ya hay en el proyecto con las del archivo.
 * `ajenas`: hay pagos con una llave que el archivo no trae (otra carga, otra
 * versión: no se mezcla). `faltantes`: llaves del archivo que aún no están (una
 * corrida que se cortó: se completan, no se duplican).
 */
export function compararLlaves(existentes: readonly string[], delArchivo: readonly string[]): { ajenas: string[]; faltantes: string[] } {
  const archivo = new Set(delArchivo);
  const ya = new Set(existentes);
  return {
    ajenas: existentes.filter((k) => !archivo.has(k)),
    faltantes: delArchivo.filter((k) => !ya.has(k)),
  };
}

const aCentavosFirmado = (m: string): bigint => {
  const negativo = m.startsWith("-");
  const [e, d = ""] = (negativo ? m.slice(1) : m).split(".");
  const c = BigInt(e! + d.padEnd(2, "0"));
  return negativo ? -c : c;
};
const deCentavos = (c: bigint): string => {
  const negativo = c < BigInt(0);
  const abs = (negativo ? -c : c).toString().padStart(3, "0");
  return `${negativo ? "-" : ""}${abs.slice(0, -2)}.${abs.slice(-2)}`;
};

/**
 * Lo que la simulación (`--simular`) dice de los pagos: renglones y suma por
 * forma de pago, caja contra especie/permuta, y unidades afectadas. Aritmética
 * en centavos enteros: informa, no decide cifras del negocio.
 */
export function resumenDePagos(pagos: readonly { etiqueta: string; monto: string; forma_pago: string }[]): {
  renglones: number;
  unidades: number;
  caja: string;
  no_caja: string;
  por_forma: Record<string, { renglones: number; monto: string }>;
} {
  const por: Record<string, { renglones: number; centavos: bigint }> = {};
  let caja = BigInt(0);
  let noCaja = BigInt(0);
  for (const p of pagos) {
    const c = aCentavosFirmado(p.monto);
    const f = (por[p.forma_pago] ??= { renglones: 0, centavos: BigInt(0) });
    f.renglones += 1;
    f.centavos += c;
    if (p.forma_pago === "especie" || p.forma_pago === "permuta") noCaja += c;
    else caja += c;
  }
  return {
    renglones: pagos.length,
    unidades: new Set(pagos.map((p) => p.etiqueta)).size,
    caja: deCentavos(caja),
    no_caja: deCentavos(noCaja),
    por_forma: Object.fromEntries(Object.entries(por).map(([k, v]) => [k, { renglones: v.renglones, monto: deCentavos(v.centavos) }])),
  };
}
