import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Convierte el tablero del prototipo (JSON con hojas) al formato de onboarding
 * y de complementos — task 066, fase 2 (Rubén Darío 71).
 *
 *   npm run tablero:convertir -- <perfil.json> <tablero.json> <carpeta de salida>
 *   npm run tablero:convertir -- Desarrollo/plataforma/ingesta/perfiles_tablero/rd71.json \
 *     Desarrollo/plataforma/salida/rd71/rd71-data.json Desarrollo/plataforma/salida/rd71
 *
 * Escribe `onboarding_<sufijo>.json` (para `proyecto:sembrar`) y
 * `complementos_<sufijo>.json` (para `proyecto:complementar`). Las dos salidas
 * traen nombres de compradores: viven en `salida/` (gitignorado, regla 7).
 *
 * Reglas que cumple:
 *  - Ninguna cifra se calcula (reglas 1 y 2): cada monto y cada m² se copia
 *    tal cual de la fuente, como cadena decimal. Si un número no cabe en
 *    decimal de dos lugares, el conversor falla; no redondea.
 *  - Cada fila lleva `fuente_ref` = { archivo, hoja, fila, perfil } (regla 3).
 *    `fila` es la posición del renglón en la hoja del tablero contando el
 *    encabezado como fila 1 (primer renglón de datos = 2); el tablero lo genera
 *    el prototipo desde el Modelo del comité (ver `origen_tablero` en el perfil).
 *    Los renglones del plan agregan `concepto_original` y, en moneda extranjera,
 *    `tipo_cambio` con su origen en Config.
 *  - El mapeo (estatus, partidas, conceptos del plan) es dato: el perfil
 *    (regla 8). Un valor sin equivalente hace fallar la conversión; no se
 *    adivina.
 *  - Pagos recibidos (fase 3): se convierten por UNIDAD EXPLÍCITA
 *    (`Pagos_Recibidos.unidad`), nunca por comprador. El Modelo del comité no
 *    es del formato "Modelo Financiero AI" (no trae `Conglomerado de Gastos ` ni
 *    `Avance de Egresos`, y su ledger de ingresos nombra la unidad de varias
 *    maneras), así que sus pagos no entran por `/carga`. Cada fila lleva
 *    `forma_pago` (`tipo` especie -> especie, aportacion -> permuta: no es caja)
 *    y su cita. Los gastos NO se convierten (ver el plan, fase 3).
 *  - Los m² de diseño tampoco: el formato no tiene columna para ellos (los
 *    usará la capa "Áreas" de la fachada).
 *
 * Este archivo es puro (no toca la base). Lo usan `tablero:convertir` y
 * `lib/pruebas-onboarding-rd71.ts`.
 */

export type Perfil = {
  perfil: string;
  origen_tablero: string;
  tipo_cambio: { clave_config: string };
  sufijo_salida: string;
  organizacion_slug: string;
  proyecto: {
    slug: string;
    nombre: string;
    tipo: string;
    fase: string;
    tour_virtual_url: string | null;
  };
  estatus: Record<string, string>;
  partidas: Record<string, { nombre: string; naturaleza: string }>;
  plan_concepto: {
    tipo: "exacto" | "prefijo";
    texto: string;
    concepto: string;
    numero?: "sufijo";
    numero_fijo?: number;
  }[];
  /** Origen que se escribe en cada fila (check de `origen`): el tablero es una reconstrucción. */
  origen?: "excel" | "reconstruido";
  pagos?: {
    hoja: string;
    forma_pago: Record<string, string>;
    tipo_forma_pago: Record<string, string>;
    concepto: { tipo: "prefijo"; texto: string; concepto: string }[];
    cliente?: { estatus_con_comprador: string[]; sin_cliente_si_hay_devolucion: boolean };
  };
};

/** El archivo del tablero tal como se registra en `ingesta.documentos` (sin subirlo a Storage). */
export type DocumentoFuente = { nombre_archivo: string; hash_sha256: string; bytes: number };

type Fila = Record<string, unknown>;
export type Tablero = Record<string, Fila[]>;
type FuenteRef = { archivo: string; hoja: string; fila: number; perfil: string };

export type Onboarding = {
  organizacion_slug: string;
  proyecto: Perfil["proyecto"] & { ubicacion: string | null };
  unidades: {
    etiqueta: string;
    nivel: string | null;
    m2_interior: string;
    m2_exterior: string;
    precio_lista: string | null;
    estatus: string;
    cliente: string | null;
    fecha_venta: string | null;
    nota_legal: string | null;
    fuente_ref: FuenteRef;
  }[];
};

export type PagoRecibido = {
  etiqueta: string;
  concepto: string;
  monto: string;
  fecha_recibido: string;
  forma_pago: string;
  nota: string | null;
  /** Ordinal entre los renglones idénticos (unidad, fecha, monto, concepto): hace estable la llave. */
  numero: number;
  /** Si se le atribuye el comprador actual de la unidad (regla del perfil; I2). */
  atribuir_cliente: boolean;
  fuente_ref: FuenteRef & {
    referencia_original: string;
    forma_pago_original: string | null;
    tipo_original: string | null;
    cliente_motivo: "comprador_actual" | "unidad_con_devolucion" | "estatus_sin_comprador" | "sin_regla";
  };
};

export type Complementos = {
  organizacion_slug: string;
  proyecto_slug: string;
  /** Valor del check de `origen` con el que se escribe todo lo del archivo. */
  origen?: "excel" | "reconstruido";
  /** El tablero de origen, para registrarlo en `ingesta.documentos` y ligar `documento_id`. */
  documento?: DocumentoFuente;
  unidades: {
    etiqueta: string;
    precio_lista: string | null;
    estatus: string;
    canal: null;
    cliente: string | null;
    fecha_venta: string | null;
    nota_legal: string | null;
    fuente_ref: FuenteRef;
  }[];
  presupuesto: { partida: string; naturaleza: string; monto: string; fuente_ref: FuenteRef }[];
  plan_pagos: {
    etiqueta: string;
    numero_pago: number;
    concepto: string;
    monto: string;
    fecha_programada: string;
    fuente_ref: FuenteRef & {
      concepto_original: string;
      moneda: string;
      monto_original: string | null;
      tipo_cambio?: { valor: string; fuente: { hoja: string; clave: string } };
    };
  }[];
  pagos_recibidos?: PagoRecibido[];
};

const DECIMAL = /^\d+(\.\d{1,2})?$/;
const DECIMAL_FIRMADO = /^-?\d+(\.\d{1,2})?$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MONEDAS = ["MXN", "USD"];

function fallar(mensaje: string): never {
  throw new Error(`Conversión del tablero: ${mensaje}`);
}

function hoja(tablero: Tablero, nombre: string): Fila[] {
  const filas = tablero[nombre];
  if (!Array.isArray(filas)) fallar(`falta la hoja "${nombre}"`);
  return filas;
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== "string") fallar(`se esperaba texto y llegó ${JSON.stringify(valor)}`);
  return valor.trim() === "" ? null : valor;
}

/** Número o cadena decimal -> cadena decimal tal cual; nunca redondea ni calcula. */
function decimal(valor: unknown, donde: string): string {
  const s = typeof valor === "number" ? String(valor) : typeof valor === "string" ? valor.trim() : "";
  if (!DECIMAL.test(s)) fallar(`${donde}: "${String(valor)}" no es un decimal de hasta dos lugares`);
  return s;
}

/** Como `decimal`, pero admite signo: una devolución es un pago negativo. */
function decimalFirmado(valor: unknown, donde: string): string {
  const s = typeof valor === "number" ? String(valor) : typeof valor === "string" ? valor.trim() : "";
  if (!DECIMAL_FIRMADO.test(s)) fallar(`${donde}: "${String(valor)}" no es un decimal de hasta dos lugares`);
  return s;
}

function decimalONulo(valor: unknown, donde: string): string | null {
  return valor === null || valor === undefined || valor === "" ? null : decimal(valor, donde);
}

function fecha(valor: unknown, donde: string): string {
  if (typeof valor !== "string" || !FECHA.test(valor)) fallar(`${donde}: fecha inválida ${JSON.stringify(valor)}`);
  return valor;
}

function configurado(tablero: Tablero, clave: string): string | null {
  const fila = hoja(tablero, "Config").find((c) => c.clave === clave);
  return fila ? texto(fila.valor) : null;
}

function conceptoDelPlan(perfil: Perfil, crudo: string, donde: string): { concepto: string; numero: number } {
  for (const regla of perfil.plan_concepto) {
    if (!(regla.tipo === "exacto" ? crudo === regla.texto : crudo.startsWith(regla.texto))) continue;
    if (regla.numero === "sufijo") {
      const sufijo = crudo.slice(regla.texto.length);
      if (!/^\d+$/.test(sufijo)) fallar(`${donde}: el concepto "${crudo}" debería terminar en un número`);
      return { concepto: regla.concepto, numero: Number(sufijo) };
    }
    if (typeof regla.numero_fijo !== "number") fallar(`${donde}: la regla de "${regla.texto}" no dice cómo numerar`);
    return { concepto: regla.concepto, numero: regla.numero_fijo };
  }
  return fallar(`${donde}: el concepto de plan "${crudo}" no tiene equivalente en el perfil`);
}

/** Partida del perfil por nombre exacto o, si no hay, sin un paréntesis final ("Obra (A, B)" -> "Obra"). */
function partidaDelPerfil(perfil: Perfil, crudo: string): { nombre: string; naturaleza: string } | undefined {
  return perfil.partidas[crudo] ?? perfil.partidas[crudo.replace(/\s*\([^)]*\)\s*$/, "")];
}

export function convertirTablero(
  perfil: Perfil,
  tablero: Tablero,
  archivo: string,
  documento?: DocumentoFuente,
): { onboarding: Onboarding; complementos: Complementos } {
  const ref = (nombreHoja: string, indice: number): FuenteRef => ({
    archivo,
    hoja: nombreHoja,
    fila: indice + 2,
    perfil: perfil.perfil,
  });

  // --- Unidades -----------------------------------------------------------
  const filasUnidades = hoja(tablero, "Unidades");
  const total = configurado(tablero, "unidades_total");
  if (total !== null && Number(total) !== filasUnidades.length) {
    fallar(`Config.unidades_total dice ${total} y la hoja Unidades trae ${filasUnidades.length}`);
  }
  const vistas = new Set<string>();
  const unidades = filasUnidades.map((u, i) => {
    const donde = `Unidades fila ${i + 2}`;
    const etiqueta = texto(u.etiqueta);
    if (!etiqueta) fallar(`${donde}: unidad sin etiqueta`);
    if (vistas.has(etiqueta)) fallar(`${donde}: etiqueta "${etiqueta}" repetida`);
    vistas.add(etiqueta);
    const crudo = texto(u.estatus);
    const estatus = crudo === null ? undefined : perfil.estatus[crudo];
    if (!estatus) fallar(`${donde} (${etiqueta}): estatus "${String(u.estatus)}" sin equivalente en el perfil`);
    const f = texto(u.fecha_contrato);
    const precio_lista = decimalONulo(u.precio, `${donde} (${etiqueta}) precio`);
    if (precio_lista === null && estatus !== "disponible" && estatus !== "apartada") {
      fallar(`${donde} (${etiqueta}): una unidad "${estatus}" no puede tener precio nulo (solo disponible o apartada)`);
    }
    return {
      etiqueta,
      nivel: u.nivel === null || u.nivel === undefined ? null : String(u.nivel),
      m2_interior: decimal(u.m2int_contrato, `${donde} (${etiqueta}) m2int_contrato`),
      m2_exterior: decimal(u.m2ext_contrato, `${donde} (${etiqueta}) m2ext_contrato`),
      precio_lista,
      estatus,
      cliente: texto(u.cliente),
      fecha_venta: f === null ? null : fecha(f, `${donde} (${etiqueta}) fecha_contrato`),
      nota_legal: texto(u.nota_legal),
      fuente_ref: ref("Unidades", i),
    };
  });

  const ubicacion = configurado(tablero, "ubicacion");
  if (!ubicacion) fallar("Config no trae `ubicacion`");

  // --- Presupuesto --------------------------------------------------------
  const partidasVistas = new Set<string>();
  const presupuesto = hoja(tablero, "Presupuesto").map((p, i) => {
    const donde = `Presupuesto fila ${i + 2}`;
    const crudo = texto(p.partida);
    const equivalente = crudo === null ? undefined : partidaDelPerfil(perfil, crudo);
    if (!crudo || !equivalente) fallar(`${donde}: la partida "${String(p.partida)}" no tiene equivalente en el perfil`);
    if (partidasVistas.has(equivalente.nombre)) fallar(`${donde}: la partida "${equivalente.nombre}" está repetida`);
    partidasVistas.add(equivalente.nombre);
    return {
      partida: equivalente.nombre,
      naturaleza: equivalente.naturaleza,
      monto: decimal(p.monto, `${donde} monto`),
      fuente_ref: ref("Presupuesto", i),
    };
  });

  // --- Plan de pagos contractual -----------------------------------------
  const numerosVistos = new Set<string>();
  const plan_pagos = hoja(tablero, "Plan_Contrato").map((p, i) => {
    const donde = `Plan_Contrato fila ${i + 2}`;
    const etiqueta = texto(p.unidad);
    if (!etiqueta || !vistas.has(etiqueta)) fallar(`${donde}: la unidad "${String(p.unidad)}" no está en Unidades`);
    const conceptoOriginal = texto(p.concepto) ?? "";
    const { concepto, numero } = conceptoDelPlan(perfil, conceptoOriginal, donde);
    const moneda = texto(p.moneda);
    if (!moneda || !MONEDAS.includes(moneda)) fallar(`${donde}: moneda "${String(p.moneda)}" desconocida`);
    const monto = decimal(p.monto, `${donde} monto`);
    if (Number(monto) <= 0) fallar(`${donde}: monto no positivo`);
    // El número sale del concepto (regla del perfil), no del orden de la fuente.
    if (numerosVistos.has(`${etiqueta}:${numero}`)) fallar(`${donde}: "${conceptoOriginal}" repetido en la unidad ${etiqueta}`);
    numerosVistos.add(`${etiqueta}:${numero}`);
    const montoOriginal = decimalONulo(p.monto_original, `${donde} monto_original`);
    let tipoCambio: Complementos["plan_pagos"][number]["fuente_ref"]["tipo_cambio"];
    if (moneda !== "MXN") {
      if (montoOriginal === null) fallar(`${donde}: renglón en ${moneda} sin monto_original`);
      const clave = perfil.tipo_cambio.clave_config;
      const valor = configurado(tablero, clave);
      if (valor === null) fallar(`${donde}: hay renglones en ${moneda} y Config no trae "${clave}"`);
      tipoCambio = { valor: decimal(valor, `Config.${clave}`), fuente: { hoja: "Config", clave } };
    }
    return {
      etiqueta,
      numero_pago: numero,
      concepto,
      monto,
      fecha_programada: fecha(p.fecha, `${donde} fecha`),
      // El monto ya viene en pesos; el original en dólares se conserva en la cita.
      fuente_ref: {
        ...ref("Plan_Contrato", i),
        concepto_original: conceptoOriginal,
        moneda,
        monto_original: montoOriginal,
        ...(tipoCambio ? { tipo_cambio: tipoCambio } : {}),
      },
    };
  });

  // --- Pagos recibidos (por unidad explícita) -----------------------------
  const estatusDe = new Map(unidades.map((u) => [u.etiqueta, u.estatus]));
  const pagos_recibidos = perfil.pagos ? convertirPagos(perfil.pagos, tablero, estatusDe, ref) : undefined;

  return {
    onboarding: {
      organizacion_slug: perfil.organizacion_slug,
      proyecto: { ...perfil.proyecto, ubicacion },
      unidades,
    },
    complementos: {
      organizacion_slug: perfil.organizacion_slug,
      proyecto_slug: perfil.proyecto.slug,
      ...(perfil.origen ? { origen: perfil.origen } : {}),
      ...(documento ? { documento } : {}),
      unidades: unidades.map((u) => ({
        etiqueta: u.etiqueta,
        precio_lista: u.precio_lista,
        estatus: u.estatus,
        canal: null,
        cliente: u.cliente,
        fecha_venta: u.fecha_venta,
        nota_legal: u.nota_legal,
        fuente_ref: u.fuente_ref,
      })),
      presupuesto,
      plan_pagos,
      ...(pagos_recibidos ? { pagos_recibidos } : {}),
    },
  };
}

function convertirPagos(
  reglas: NonNullable<Perfil["pagos"]>,
  tablero: Tablero,
  estatusDe: ReadonlyMap<string, string>,
  ref: (hoja: string, indice: number) => FuenteRef,
): PagoRecibido[] {
  const unidades = estatusDe;
  const ordinales = new Map<string, number>();
  // Unidades con al menos una devolución (monto negativo): su comprador actual
  // no es necesariamente quien pagó (venta cancelada y vuelta a vender).
  const conDevolucion = new Set<string>();
  // Se decide con el monto YA normalizado (cadena o número en la fuente): un "-100.00" como
  // texto también es una devolución.
  hoja(tablero, reglas.hoja).forEach((p, i) => {
    const e = texto(p.unidad);
    if (e && decimalFirmado(p.monto, `${reglas.hoja} fila ${i + 2} monto`).startsWith("-")) conDevolucion.add(e);
  });
  return hoja(tablero, reglas.hoja).map((p, i) => {
    const donde = `${reglas.hoja} fila ${i + 2}`;
    const etiqueta = texto(p.unidad);
    // La unidad viene EXPLÍCITA en el renglón; si no existe en Unidades, no se adivina por comprador.
    if (!etiqueta || !unidades.has(etiqueta)) fallar(`${donde}: la unidad "${String(p.unidad)}" no está en Unidades`);
    const referencia = texto(p.referencia) ?? "";
    const regla = reglas.concepto.find((r) => referencia.startsWith(r.texto));
    if (!regla) fallar(`${donde}: la referencia "${referencia}" no tiene equivalente de concepto en el perfil`);
    const tipo = texto(p.tipo);
    const formaCruda = texto(p.forma_pago);
    let forma_pago: string | undefined;
    if (tipo !== null) {
      forma_pago = reglas.tipo_forma_pago[tipo];
      if (!forma_pago) fallar(`${donde} (${etiqueta}): el tipo "${tipo}" no tiene forma de pago en el perfil`);
    } else {
      forma_pago = formaCruda === null ? undefined : reglas.forma_pago[formaCruda];
      if (!forma_pago) fallar(`${donde} (${etiqueta}): la forma de pago "${String(p.forma_pago)}" no tiene equivalente en el perfil`);
    }
    const monto = decimalFirmado(p.monto, `${donde} monto`);
    if (Number(monto) === 0) fallar(`${donde} (${etiqueta}): monto cero`);
    const fecha_recibido = fecha(p.fecha_pago, `${donde} fecha_pago`);
    let cliente_motivo: PagoRecibido["fuente_ref"]["cliente_motivo"] = "sin_regla";
    let atribuir_cliente = false;
    if (reglas.cliente) {
      if (!reglas.cliente.estatus_con_comprador.includes(estatusDe.get(etiqueta)!)) {
        cliente_motivo = "estatus_sin_comprador";
      } else if (reglas.cliente.sin_cliente_si_hay_devolucion && conDevolucion.has(etiqueta)) {
        cliente_motivo = "unidad_con_devolucion";
      } else {
        cliente_motivo = "comprador_actual";
        atribuir_cliente = true;
      }
    }
    const clave = `${etiqueta}|${fecha_recibido}|${monto}|${regla.concepto}`;
    const numero = (ordinales.get(clave) ?? 0) + 1;
    ordinales.set(clave, numero);
    return {
      etiqueta,
      concepto: regla.concepto,
      monto,
      fecha_recibido,
      forma_pago,
      nota: texto(p.nota),
      numero,
      atribuir_cliente,
      fuente_ref: {
        ...ref(reglas.hoja, i),
        referencia_original: referencia,
        forma_pago_original: formaCruda,
        tipo_original: tipo,
        cliente_motivo,
      },
    };
  });
}

function main(): void {
  const [rutaPerfil, rutaTablero, carpeta] = process.argv.slice(2);
  if (!rutaPerfil || !rutaTablero || !carpeta) {
    throw new Error("Uso: npm run tablero:convertir -- <perfil.json> <tablero.json> <carpeta de salida>");
  }
  const perfil = JSON.parse(readFileSync(rutaPerfil, "utf-8")) as Perfil;
  const bytes = readFileSync(rutaTablero);
  const tablero = JSON.parse(bytes.toString("utf-8")) as Tablero;
  const documento: DocumentoFuente = {
    nombre_archivo: basename(rutaTablero),
    hash_sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
  };
  const { onboarding, complementos } = convertirTablero(perfil, tablero, basename(rutaTablero), documento);

  const salidaOnboarding = join(carpeta, `onboarding_${perfil.sufijo_salida}.json`);
  const salidaComplementos = join(carpeta, `complementos_${perfil.sufijo_salida}.json`);
  writeFileSync(salidaOnboarding, JSON.stringify(onboarding, null, 2) + "\n");
  writeFileSync(salidaComplementos, JSON.stringify(complementos, null, 2) + "\n");
  console.log(
    `${onboarding.unidades.length} unidades, ${complementos.presupuesto.length} partidas de presupuesto, ` +
      `${complementos.plan_pagos.length} pagos de plan, ${complementos.pagos_recibidos?.length ?? 0} pagos recibidos.\n${salidaOnboarding}\n  ${salidaComplementos}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
