/**
 * Las reglas de la zona de carga — task 022 Fase B.
 *
 * Lógica pura, sin conexión ni `next/headers`, igual que `lib/expediente.ts`
 * y por la misma razón: no lleva nada que le impida cargarse desde un
 * componente cliente si algún día hace falta. No se repite aquí la lista de
 * extensiones aceptadas — eso vive en `lib/ingesta/formato.ts`, que tampoco
 * lleva `server-only` — para no abrir la misma grieta que ese archivo ya
 * documenta: dos definiciones que empiezan idénticas y se separan después.
 *
 * ⚠️ **`validarArchivoDeCarga()` hoy solo la llama `subirDocumento()`.**
 * `components/carga/zona-arrastre.tsx` no valida antes de mandar el
 * formulario —mismo patrón que `components/inventario/bloque-expediente.tsx`,
 * donde el `accept` del input es la única cortesía del lado del cliente y la
 * Server Action es la que de verdad decide (corrección de code review de
 * B.3-B.5: una versión anterior de este comentario afirmaba una validación
 * temprana en el navegador que el código nunca tuvo)—. Estar exportada y sin
 * `server-only` dice "se puede llamar desde el cliente si hace falta", no
 * "ya se llama desde ahí".
 */

// Relativo y con extensión, no `@/lib/…`: este módulo lo carga
// `lib/pruebas-concurrencia-ingesta.ts` con `node --experimental-strip-types`.
import { FORMATOS, formatoDe, type Formato } from "./ingesta/formato.ts";

/**
 * 25 MB — el mismo número que el bucket `ingesta`
 * (`Desarrollo/plataforma/db/storage/crear_bucket.sh`).
 *
 * ⚠️ Está en dos lugares a propósito, igual que `TAMANIO_MAX` del expediente:
 * el límite del bucket lo aplica Supabase Storage aunque la aplicación se
 * equivoque; este lo aplica la Server Action para poder dar un mensaje que se
 * entienda en vez de un error de Storage. Si uno cambia, el otro también.
 */
export const TAMANIO_MAX_INGESTA = 26_214_400;

export type ValidacionArchivo = { ok: true } | { ok: false; mensaje: string };

/**
 * ¿Se puede subir esto a la zona de carga?
 *
 * Se decide por extensión, igual que `formatoDe()` — el mismo mecanismo que
 * `lib/ingesta/libro.ts` documenta: es más confiable que confiar en el MIME
 * que manda el navegador, que para un `.csv` varía entre `text/csv`,
 * `application/vnd.ms-excel` y `text/plain` según el sistema.
 */
export function validarArchivoDeCarga(
  nombreArchivo: string,
  bytes: number,
): ValidacionArchivo {
  if (!formatoDe(nombreArchivo)) {
    return {
      ok: false,
      mensaje: `"${nombreArchivo}" no es un formato que se acepte. Solo ${FORMATOS.join(", ")}.`,
    };
  }

  if (bytes <= 0) {
    return { ok: false, mensaje: "El archivo está vacío." };
  }

  if (bytes > TAMANIO_MAX_INGESTA) {
    return {
      ok: false,
      mensaje: `El archivo pesa ${Math.round(bytes / 1_048_576)} MB y el máximo son 25 MB.`,
    };
  }

  return { ok: true };
}

/**
 * Dónde vive el objeto dentro del bucket `ingesta`.
 *
 * Igual que `rutaDeStorage()` del expediente: no lleva el nombre que mandó el
 * cliente, solo ids que genera el servidor. El nombre original se guarda en
 * `nombre_archivo` y se usa solo para mostrarlo.
 */
export function rutaDeStorageIngesta(
  proyectoId: string,
  documentoId: string,
  formato: Formato,
): string {
  return `${proyectoId}/${documentoId}.${formato}`;
}

/**
 * Los nueve módulos de `ingesta.documentos.modulo`
 * (`documentos_modulo_check`, ampliado con `capital` en la migración 030 —
 * task 030, 4-sep-2026). El orden es el de las tarjetas en pantalla, **por
 * equipo que las alimenta**, no por tipo de dato: así las leyó Alex y así
 * las va a leer la contadora.
 *
 * Las llaves no cambian aunque cambien las etiquetas: `gastos` sigue siendo
 * la llave del Modelo Financiero (gastos e ingresos del mismo libro) porque
 * ya hay documentos en producción con ese valor.
 */
export const MODULOS_CARGA = [
  "gastos",
  "cobranza",
  "presupuesto",
  "inventario",
  "obra",
  "contratos",
  "licencias",
  "capital",
  "terreno",
] as const;

export type ModuloCarga = (typeof MODULOS_CARGA)[number];

export function esModuloCarga(valor: string): valor is ModuloCarga {
  return (MODULOS_CARGA as readonly string[]).includes(valor);
}

export type InfoModuloCarga = {
  readonly modulo: ModuloCarga;
  readonly etiqueta: string;
  /**
   * ¿Hay un perfil de mapeo que `lib/ingesta/extractor.ts` sepa interpretar
   * para este módulo? Hoy solo `gastos` — que en este perfil cubre Gastos e
   * Ingresos, las dos pestañas del mismo archivo (task 021/022). Los otros
   * siete son la Fase 5 del roadmap: un perfil nuevo por módulo, cuando
   * "este riel prometa con uno" (task 022 §9).
   */
  readonly disponible: boolean;
  /** Se pinta en la tarjeta de un módulo sin soporte, cuando lo tiene. */
  readonly consecuencia?: string;
  /**
   * Task 062: este módulo ya no espera un perfil de Excel; entra como
   * documento por "Subir documento" (el agente lo lee y se confirma).
   */
  readonly viaDocumento?: boolean;
};

/**
 * Las tarjetas de "Archivos de datos" de la zona de carga.
 *
 * 🚨 13-oct-2026 (pedido de Alex, task 060): `presupuesto`, `contratos` y
 * `licencias` ya NO se pintan aquí. El presupuesto entra por su propio
 * camino (`proyecto:complementar`, task 042) y los contratos de obra y las
 * licencias entran como PDF por la sección "Documentos" de la misma página.
 * Siguen en `MODULOS_CARGA` porque las corridas viejas y
 * `ingesta.corridas.modulo` los conocen; solo dejan de ofrecerse.
 */
export const INFO_MODULOS_CARGA: readonly InfoModuloCarga[] = [
  {
    modulo: "gastos",
    etiqueta: "Modelo Financiero",
    disponible: true,
    // Decisión de Alex, 4-sep-2026 (task 030): gastos e ingresos salen de las
    // dos pestañas del mismo libro, así que es UNA tarjeta que dice lo que
    // hace; la revisión ya se separa por hoja (task 029).
    consecuencia: "Gastos e ingresos del mes: Conglomerado de Gastos y Conglomerado Ingresos del mismo archivo.",
  },
  {
    modulo: "cobranza",
    etiqueta: "Plan de pagos",
    disponible: false,
    viaDocumento: true,
    consecuencia:
      "Lo pactado por contrato. Sube el contrato de venta en \"Subir documento\": el agente arma el plan de pagos y tú lo confirmas.",
  },
  {
    modulo: "inventario",
    etiqueta: "Inventario y precios",
    disponible: false,
    consecuencia: "Unidades y lista de precios. Se sube una vez; después, solo cambios de precio.",
  },
  {
    modulo: "obra",
    etiqueta: "Avance de obra",
    disponible: false,
    consecuencia: "Los cortes de avance físico por concepto: la curva-S. No son los contratos.",
  },
  {
    modulo: "capital",
    etiqueta: "Capital",
    disponible: false,
    consecuencia: "Estructura de capital: socios, aportaciones y distribuciones.",
  },
  {
    modulo: "terreno",
    etiqueta: "Terreno",
    disponible: false,
    viaDocumento: true,
    // Alex, 4-sep-2026: qué debe caber aquí cuando tenga perfil. Task 062: se
    // sube como documento; su aplicación a la base llega con el primer term
    // sheet real (fase D).
    consecuencia:
      "Aportación, compra o hipoteca y la participación que representa. Súbelo en \"Subir documento\": el agente lo lee; aplicarlo a la base se habilita con el primer term sheet real.",
  },
];

/**
 * Los seis estados de una tarjeta de módulo — task 009 §9, task 022 B.3/B.4,
 * task 026 Fase 1.
 *
 * No es lo mismo que `estado` de `ingesta.corridas`: esto es lo que la
 * tarjeta pinta. Hasta el task 026, `rechazada` colapsaba dentro de `error`
 * — y por eso una corrida descartada habría ofrecido "Reintentar", que no
 * tiene sentido: descartarla fue una decisión, no una falla. Ahora es su
 * propio estado, y `ultimaCorridaPorModulo()` la salta para que la tarjeta
 * vuelva a mostrar la última corrida que sí importa.
 */
export type EstadoTarjeta =
  | "sin_cargar"
  | "en_proceso"
  | "en_revision"
  | "promovida"
  | "rechazada"
  | "error";

/**
 * Lo mínimo de una corrida que hace falta para decidir su tarjeta — no el
 * tipo completo de `lib/queries/ingesta.ts`, a propósito: ese módulo ya
 * importa de aquí (`ModuloCarga`), y depender de él de vuelta sería un ciclo.
 * Un tipo estructural mínimo evita el ciclo sin perder seguridad de tipos —
 * cualquier `CorridaConDocumento` real ya cumple esta forma.
 */
export type CorridaMinima = {
  readonly estado:
    | "pendiente"
    | "extrayendo"
    | "en_revision"
    | "promovida"
    | "rechazada"
    | "error";
  readonly renglonesLeidos: number;
  readonly errorTexto: string | null;
};

export function estadoDeTarjeta(
  corrida: CorridaMinima | null | undefined,
): EstadoTarjeta {
  if (!corrida) return "sin_cargar";
  switch (corrida.estado) {
    case "pendiente":
    case "extrayendo":
      return "en_proceso";
    case "en_revision":
      return "en_revision";
    case "promovida":
      return "promovida";
    case "rechazada":
      return "rechazada";
    case "error":
      return "error";
  }
}

/**
 * ¿Esta corrida está en `en_revision` porque nadie reconoció el layout, y no
 * porque haya renglones dudosos que revisar?
 *
 * La señal es `renglonesLeidos === 0`: la rama de firma no reconocida de
 * `procesarCorrida()` (`lib/ingesta/extractor.ts`) marca `en_revision` con
 * `errorTexto` puesto y **nunca llega a T3**, así que `renglonesLeidos` se
 * queda en su default de 0. Cualquier otra razón para `en_revision` (T4, la
 * validación contra `Avance de Egresos`) ya extrajo renglones de verdad.
 */
export function esLayoutNoReconocido(
  corrida: CorridaMinima | null | undefined,
): boolean {
  return (
    corrida?.estado === "en_revision" &&
    corrida.renglonesLeidos === 0 &&
    corrida.errorTexto !== null
  );
}

/**
 * ¿Se puede descartar esta corrida? — task 026 Fase 1.
 *
 * Solo las que ya se detuvieron esperando a un humano: `en_revision` (con o
 * sin renglones — un archivo reconocido pero equivocado también se descarta)
 * y `error`. Nunca `promovida` (ya escribió en `canonico`; deshacer eso es
 * otra cosa), nunca `pendiente`/`extrayendo` (el extractor puede estar
 * escribiendo renglones en este instante), y `rechazada` ya lo está.
 */
export function puedeDescartarse(
  corrida: CorridaMinima | null | undefined,
): boolean {
  return corrida?.estado === "en_revision" || corrida?.estado === "error";
}

/**
 * La corrida más reciente de cada módulo **que no esté descartada**, a partir
 * por `iniciadaEn` descendente — que es justo lo que devuelve
 * `corridasRecientes()`. No reordena ni asume nada más: si la lista llega en
 * otro orden, el resultado es el de la primera que aparezca por módulo, no
 * necesariamente la más nueva. Documentado aquí y no verificado en runtime a
 * propósito — es una función pura, y quien la llama controla el orden.
 */
export function ultimaCorridaPorModulo<
  T extends { modulo: ModuloCarga | null; estado: CorridaMinima["estado"] },
>(corridas: readonly T[]): Map<ModuloCarga, T> {
  const mapa = new Map<ModuloCarga, T>();
  for (const corrida of corridas) {
    // Una `rechazada` no representa al módulo: es exactamente lo que el
    // usuario pidió dejar de ver (task 026). Sin esto, el CSV de prueba del
    // 2-sep-2026 seguía siendo "la última corrida de Gastos" por encima del
    // Mes 01 promovido, y reabría el diálogo de layout en cada visita.
    if (corrida.estado === "rechazada") continue;
    if (corrida.modulo && !mapa.has(corrida.modulo)) {
      mapa.set(corrida.modulo, corrida);
    }
  }
  return mapa;
}
