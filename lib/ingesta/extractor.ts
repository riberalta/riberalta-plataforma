import "server-only";

import { and, eq, inArray, isNull, like, sql } from "drizzle-orm";
// Relativos y con extensión, no `@/lib/…` — igual que `lib/db/alcance.ts` y
// `lib/ingesta/alcance-de-corrida.ts`, y por la misma razón: este módulo lo
// carga `lib/pruebas-concurrencia-ingesta.ts` con
// `node --experimental-strip-types`, que no conoce el alias `@/`.
import { actualizarEn, insertarEn, seleccionarEn, type Alcance } from "../db/alcance.ts";
import {
  corridasInIngesta,
  documentosInIngesta,
  gastosInCanonico,
  perfilesMapeoInIngesta,
  renglonesInIngesta,
} from "../db/schema.ts";
import { crearClienteServicio } from "../supabase/servicio.ts";
import { db } from "../db/index.ts";

import { procesarDocumentoLibre } from "../documentos-libres/procesar.ts";
import { alcanceDeCorrida } from "./alcance-de-corrida.ts";
import { extraerCifrasControlSemanal } from "./cifras-control-gastos-semanal.ts";
import { extraerCifrasControl } from "./cifras-control-modelo-financiero-ai.ts";
import { MINUTOS_DE_TIMEOUT_BARRIDO } from "./config.ts";
import { detectarPerfil, type ResultadoDeteccion } from "./firma-layout.ts";
import { formatoDe, leerLibro, LibroIlegible, FormatoNoSoportado, type Libro } from "./libro.ts";
import { mapearGastosSemanal, PREFIJO_LLAVE_SEMANAL } from "./mapeo-gastos-semanal.ts";
import {
  mapearGastos,
  mapearIngresos,
  type PropuestaGasto,
  type PropuestaPago,
  type RenglonPropuesto,
} from "./mapeo-modelo-financiero-ai.ts";
import type { PerfilActivo, PerfilMapeo } from "./perfil.ts";
import { sumarDecimales } from "./dinero.ts";

/**
 * El orquestador de la corrida — T1 a T4, task 009/022 Fase A y B.
 *
 * ---------------------------------------------------------------------------
 * Probado contra Postgres real — ver task 022 Fase A y Fase B en el task doc
 * ---------------------------------------------------------------------------
 * El pipeline completo (`alcanceDeCorrida` → `seleccionarEn` → `detectarPerfil`
 * → `mapear*` → `insertarEn` → `extraerCifrasControl`) corrió de punta a punta
 * contra una base desechable real (Postgres en Docker): 1,818 renglones insertados por la frontera
 * completa, reconciliación exacta contra `Avance de Egresos`
 * ($810,389,633.41). **Lo que sigue sin probarse** es la descarga real desde
 * Supabase Storage (la desechable solo da Postgres) y las dos rutas HTTP con una
 * petición de verdad — eso es responsabilidad de quien conecte Fase B contra
 * un despliegue real.
 *
 * ---------------------------------------------------------------------------
 * Sin memoria entre invocaciones
 * ---------------------------------------------------------------------------
 * `procesarCorrida()` es la única función pública. Recibe solo `corridaId`,
 * relee todo lo que necesita de la base y de Storage, y no asume qué paso
 * quedó a medias — lo lee de `corridas.paso`. Es lo que permite que el barrido
 * de `pg_cron` reencole llamando otra vez a esta misma función sin pasarle
 * nada más.
 */

const HOJAS_LEDGER = ["Conglomerado de Gastos ", "Conglomerado Ingresos"] as const;

export class CorridaInvalida extends Error {}

/**
 * Corrida + su documento, por las puertas — dos `seleccionarEn()` en vez de un
 * `join` crudo. Es un viaje más a la base, pero mantiene este archivo fuera de
 * la lista de excepciones de `eslint.config.mjs` para el caso normal: para
 * cuando se llega aquí ya se resolvió un `Alcance` (vía `alcanceDeCorrida()`),
 * así que no hay motivo para no pasar por la frontera.
 */
async function corridaConDocumento(alcance: Alcance, corridaId: string) {
  const [corrida] = await seleccionarEn(
    alcance,
    corridasInIngesta,
    eq(corridasInIngesta.id, corridaId),
  );
  if (!corrida) throw new CorridaInvalida(`La corrida ${corridaId} no existe.`);

  const [documento] = await seleccionarEn(
    alcance,
    documentosInIngesta,
    eq(documentosInIngesta.id, corrida.documentoId),
  );
  if (!documento?.rutaStorage) {
    throw new CorridaInvalida(`El documento de la corrida ${corridaId} no tiene archivo en Storage.`);
  }

  return {
    rutaStorage: documento.rutaStorage,
    nombreArchivo: documento.nombreArchivo,
    documentoId: documento.id,
    modo: corrida.modo,
  };
}

/** T1 — descarga el archivo de Storage. Los bytes no se guardan entre pasos: cada invocación los vuelve a bajar. */
async function descargarArchivo(rutaStorage: string): Promise<Uint8Array> {
  const supabase = await crearClienteServicio();
  const { data, error } = await supabase.storage.from("ingesta").download(rutaStorage);
  if (error || !data) {
    throw new CorridaInvalida(`No se pudo descargar "${rutaStorage}" de Storage: ${error?.message}`);
  }
  return new Uint8Array(await data.arrayBuffer());
}

/** Los perfiles activos de la organización, con su `definicion` ya tipada. */
async function perfilesActivosDe(organizacionId: string): Promise<PerfilActivo[]> {
  const filas = await db
    .select({
      id: perfilesMapeoInIngesta.id,
      organizacionId: perfilesMapeoInIngesta.organizacionId,
      nombre: perfilesMapeoInIngesta.nombre,
      version: perfilesMapeoInIngesta.version,
      firmaLayout: perfilesMapeoInIngesta.firmaLayout,
      definicion: perfilesMapeoInIngesta.definicion,
      aprobadoPor: perfilesMapeoInIngesta.aprobadoPor,
    })
    .from(perfilesMapeoInIngesta)
    .where(
      and(
        eq(perfilesMapeoInIngesta.organizacionId, organizacionId),
        eq(perfilesMapeoInIngesta.activo, true),
      ),
    );

  // Task 010 Decisión 3: "un perfil sin aprobado_por no extrae nada". Se
  // filtra aquí y no en el SQL para que el motivo quede en el código, no
  // escondido en un `where` que alguien podría aflojar sin leer este
  // comentario.
  return filas
    .filter((fila) => fila.aprobadoPor !== null)
    .map((fila) => ({
      id: fila.id,
      organizacionId: fila.organizacionId,
      nombre: fila.nombre,
      version: fila.version,
      firmaLayout: fila.firmaLayout,
      definicion: fila.definicion as PerfilMapeo,
    }));
}

async function marcarCorrida(
  alcance: Alcance,
  corridaId: string,
  cambios: Partial<{
    paso: "registrar" | "detectar_firma" | "extraer" | "validar";
    estado: "pendiente" | "extrayendo" | "en_revision" | "promovida" | "rechazada" | "error";
    perfilId: string;
    renglonesLeidos: number;
    renglonesOk: number;
    renglonesDuda: number;
    errorTexto: string | null;
    terminadaEn: string;
    ultimoIntentoEn: string;
  }>,
): Promise<void> {
  await actualizarEn(alcance, corridasInIngesta, cambios, eq(corridasInIngesta.id, corridaId));
}

/**
 * El único caso donde no hay `Alcance` que pasarle a `actualizarEn()`: cuando
 * `alcanceDeCorrida()` mismo no pudo resolver uno (usuario desactivado, o que
 * perdió el proyecto). Sin un actor válido no hay a nombre de quién escribir
 * un hecho, pero sí hay que dejar la corrida en `error` en vez de colgada en
 * `pendiente` para siempre.
 *
 * Es telemetría de proceso (`estado`, `error_texto`), no un hecho financiero
 * — el mismo tipo de excepción que task 009 §8 ya sanciona para el barrido de
 * `pg_cron`: "mientras solo reencole... no escribe hechos y puede vivir sin
 * Alcance". Se usa el cliente crudo a propósito, acotado a esta única llamada.
 */
async function marcarCorridaSinAlcance(corridaId: string, motivo: string): Promise<void> {
  await db
    .update(corridasInIngesta)
    .set({ estado: "error", errorTexto: motivo })
    .where(eq(corridasInIngesta.id, corridaId));
}

/**
 * El candado de concurrencia real — task 022 Fase B, cierra la deuda que dejó
 * abierta el code review de Fase A (hallazgo HIGH).
 *
 * ---------------------------------------------------------------------------
 * Por qué no es `pg_advisory_lock`
 * ---------------------------------------------------------------------------
 * `lib/db/index.ts` conecta por el **transaction pooler** de Supavisor (puerto
 * 6543, `prepare: false` a propósito por esa misma razón). Un lock de sesión
 * (`pg_advisory_lock`/`pg_advisory_unlock`) no es seguro ahí: cada sentencia
 * puede caer en una conexión física distinta, así que el lock y el unlock
 * pueden terminar en conexiones distintas y el lock queda pegado para
 * siempre. Hacerlo bien pediría reservar una conexión dedicada para todo el
 * ciclo de vida de la corrida — mantenerla viva durante la descarga de
 * Storage y las cuatro escrituras es peor que el problema que resuelve.
 *
 * ---------------------------------------------------------------------------
 * El claim: un `UPDATE ... WHERE ... RETURNING`
 * ---------------------------------------------------------------------------
 * En vez de un lock, una transición de estado condicional: solo se reclama una
 * corrida que sigue en un estado reclamable (`pendiente`, o `extrayendo` con
 * `ultimo_intento_en` viejo — el mismo umbral que usa `corridas_barrido_idx`,
 * importado de `config.ts` para que no haya dos definiciones de "esto se ve
 * atorado"). Postgres serializa los `UPDATE` concurrentes sobre la misma fila:
 * de dos invocaciones que compitan por la misma corrida, la del `WHERE` que
 * evalúa después de que la primera ya comprometió su cambio simplemente no
 * encuentra fila que actualizar, y `actualizarEn()` devuelve `[]`. No hace
 * falta una sentencia aparte de lock/unlock, ni mantener una conexión viva.
 *
 * ---------------------------------------------------------------------------
 * `barrido.ts` ya no escribe `ultimo_intento_en` por su cuenta
 * ---------------------------------------------------------------------------
 * Antes, `correrBarrido()` escribía `intentos`/`ultimo_intento_en` **antes**
 * de llamar a `procesarCorrida()`. Con el claim viviendo aquí, ese
 * pre-escribir se volvió contraproducente: dejaba la fila "fresca" antes de
 * que el claim de esta función pudiera evaluar si de verdad seguía atorada, y
 * el propio barrido se habría bloqueado a sí mismo. `correrBarrido()` ahora
 * solo decide "intentos agotados → error" y deja que el claim sea el único
 * punto que decide si una corrida se puede tomar. Ver `barrido.ts`.
 *
 * Devuelve `true` si esta invocación ganó la carrera y ya dejó la corrida en
 * `extrayendo` con `ultimo_intento_en` fresco; `false` si alguien más la tenía.
 */
async function reclamarCorrida(alcance: Alcance, corridaId: string): Promise<boolean> {
  const limite = new Date(Date.now() - MINUTOS_DE_TIMEOUT_BARRIDO * 60_000).toISOString();

  const reclamadas = await actualizarEn(
    alcance,
    corridasInIngesta,
    {
      estado: "extrayendo",
      paso: "registrar",
      ultimoIntentoEn: new Date().toISOString(),
      intentos: sql`${corridasInIngesta.intentos} + 1`,
    },
    eq(corridasInIngesta.id, corridaId),
    inArray(corridasInIngesta.estado, ["pendiente", "extrayendo"]),
    sql`(${corridasInIngesta.ultimoIntentoEn} is null or ${corridasInIngesta.ultimoIntentoEn} < ${limite})`,
  );

  return reclamadas.length > 0;
}

type FilaRenglon = typeof renglonesInIngesta.$inferInsert;

function comoFilaRenglon<P>(
  renglon: RenglonPropuesto<P>,
  destino: string,
): Omit<FilaRenglon, "organizacionId" | "proyectoId"> {
  const completo = renglon.completo && renglon.propuesta !== null;
  return {
    corridaId: undefined as unknown as string, // se completa en procesarCorrida()
    hoja: renglon.hoja,
    fila: renglon.fila,
    crudo: renglon.crudo,
    propuesta: renglon.propuesta ?? {},
    destino,
    businessKey: renglon.businessKey,
    // Task 010 Decisión 2: lo que cuadra llega preaprobado y colapsado; lo
    // dudoso llega `propuesto` para que la bandeja lo muestre arriba.
    estado: completo ? "aprobado" : "propuesto",
    confianza: completo ? "1.000" : "0.500",
    motivoDuda: renglon.motivoDuda,
  };
}

/**
 * La fecha de hoy en la zona del cliente, `AAAA-MM-DD` — el corte de "solo
 * pagos realizados" del formato semanal (task 040). En UTC, una carga hecha
 * a las 19:00 de la Ciudad de México ya caería en mañana.
 */
function hoyEnMexico(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
}

type Interpretacion = {
  readonly gastos: readonly RenglonPropuesto<PropuestaGasto>[];
  readonly ingresos: readonly RenglonPropuesto<PropuestaPago>[];
  /**
   * La cifra de control de egresos del mismo archivo — se evalúa en T4.
   * `null` cuando no hay gastos que validar (el semanal manda, task 040).
   */
  readonly egresosDeControl: (() => string) | null;
  /** De dónde sale esa cifra, para el mensaje de la corrida. */
  readonly etiquetaControl: string;
  /** Aviso que queda en la corrida sin bloquearla. */
  readonly aviso: string | null;
};

const INTERPRETES = ["modelo_financiero_ai", "gastos_semanal"] as const;

/**
 * ¿Este proyecto ya recibe sus gastos por el archivo semanal? — task 040
 * §3.7-2, decisión de Alex del 28-sep-2026: si sí, la hoja de gastos del
 * archivo general se ignora; si no, el mismo pago entraría dos veces con dos
 * `business_key` distintas.
 */
async function proyectoUsaGastosSemanal(alcance: Alcance, proyectoId: string): Promise<boolean> {
  const filas = await seleccionarEn(
    alcance,
    gastosInCanonico,
    eq(gastosInCanonico.proyectoId, proyectoId),
    like(gastosInCanonico.businessKey, `${PREFIJO_LLAVE_SEMANAL}%`),
    isNull(gastosInCanonico.conocidoHasta),
    isNull(gastosInCanonico.vigenteHasta),
  ).limit(1);
  return filas.length > 0;
}

const AVISO_SEMANAL_MANDA =
  "Este proyecto recibe sus gastos por el reporte semanal: la hoja 'Conglomerado de " +
  "Gastos' de este archivo se ignoró. Solo se cargan los ingresos.";

/** Un intérprete por formato — el mapeo es dato, la forma de cada hoja todavía es código (ver `mapeo-modelo-financiero-ai.ts`). */
function interpretar(
  perfil: PerfilActivo,
  libro: Libro,
  bytes: Uint8Array,
  semanalManda: boolean,
): Interpretacion | null {
  switch (perfil.nombre) {
    case "modelo_financiero_ai":
      return {
        gastos: semanalManda ? [] : mapearGastos(libro, perfil.definicion),
        ingresos: mapearIngresos(libro, perfil.definicion),
        egresosDeControl: semanalManda ? null : () => extraerCifrasControl(bytes).egresosTotales,
        etiquetaControl: "'Ejercido a la Fecha' de Avance de Egresos",
        aviso: semanalManda ? AVISO_SEMANAL_MANDA : null,
      };
    case "gastos_semanal":
      return {
        gastos: mapearGastosSemanal(libro, perfil.definicion, hoyEnMexico()),
        ingresos: [],
        egresosDeControl: () => extraerCifrasControlSemanal(libro).egresosTotales,
        etiquetaControl: "'GRAN TOTAL' de Flujo Mensual",
        aviso: null,
      };
    default:
      return null;
  }
}

export type ResultadoProcesamiento =
  | { ok: true; estado: "en_revision"; leidos: number; ok_: number; duda: number }
  | { ok: false; motivo: string };

/**
 * Corre la corrida de principio a fin: T1 (registrar) → T2 (detectar_firma) →
 * T3 (extraer) → T4 (validar). No promueve nada — llega hasta `en_revision`,
 * igual que en el diseño original del task 009. La promoción es la Fase C.
 */
export async function procesarCorrida(corridaId: string): Promise<ResultadoProcesamiento> {
  const resolucion = await alcanceDeCorrida(corridaId);
  if (!resolucion.ok) {
    await marcarCorridaSinAlcance(corridaId, resolucion.motivo);
    return { ok: false, motivo: resolucion.motivo };
  }
  const { alcance, proyectoId } = resolucion;

  let contexto;
  try {
    contexto = await corridaConDocumento(alcance, corridaId);
  } catch (error) {
    const motivo = error instanceof Error ? error.message : String(error);
    await marcarCorrida(alcance, corridaId, { estado: "error", errorTexto: motivo });
    return { ok: false, motivo };
  }

  // --- T1: registrar -------------------------------------------------------
  //
  // 🚨 El candado de concurrencia real — task 022 Fase B, cierra el hallazgo
  // HIGH del code review de Fase A. Antes, esto era un `marcarCorrida()`
  // incondicional: una corrida disparada directo por `/api/ingesta/procesar`
  // y reencolada por `pg_cron` casi al mismo tiempo podían las dos llegar
  // aquí y las dos seguir de largo, borrando e insertando sobre el mismo
  // `corrida_id` sin ningún candado. Ahora `reclamarCorrida()` es un
  // `UPDATE ... WHERE ... RETURNING` — quien pierde la carrera se retira sin
  // tocar nada más. Ver el docstring de `reclamarCorrida()` para por qué esto
  // y no `pg_advisory_lock` (el pooler de transacción no lo permite seguro).
  const reclamada = await reclamarCorrida(alcance, corridaId);
  if (!reclamada) {
    // Ambiguo a propósito entre las dos causas reales: otra invocación ya la
    // tiene (la carrera que este candado cierra), o la corrida ya pasó de
    // `pendiente`/`extrayendo` — no hay nada que reclamar en un estado
    // terminal. Ninguna de las dos es un error de este llamado.
    return {
      ok: false,
      motivo:
        `La corrida ${corridaId} no se pudo tomar: ya está en proceso por ` +
        "otra invocación, o no está en un estado que se pueda procesar.",
    };
  }

  // Task 062: un documento libre (contrato en PDF, Word, foto…) no tiene
  // perfil de mapeo: lo lee un modelo y lo confirma un humano. Misma corrida,
  // mismo claim, otro camino — y otro bucket (`expedientes`).
  if (contexto.modo === "documento") {
    return procesarDocumentoLibre(alcance, proyectoId, corridaId, contexto.documentoId);
  }

  let bytes: Uint8Array;
  try {
    bytes = await descargarArchivo(contexto.rutaStorage);
  } catch (error) {
    const motivo = error instanceof Error ? error.message : String(error);
    await marcarCorrida(alcance, corridaId, { estado: "error", errorTexto: motivo });
    return { ok: false, motivo };
  }

  const formato = formatoDe(contexto.nombreArchivo);
  if (!formato) {
    const motivo = `"${contexto.nombreArchivo}" no es un formato soportado.`;
    await marcarCorrida(alcance, corridaId, { estado: "error", errorTexto: motivo });
    return { ok: false, motivo };
  }

  let libro;
  try {
    libro = leerLibro(bytes, contexto.nombreArchivo);
  } catch (error) {
    if (error instanceof LibroIlegible || error instanceof FormatoNoSoportado) {
      await marcarCorrida(alcance, corridaId, { estado: "error", errorTexto: error.message });
      return { ok: false, motivo: error.message };
    }
    throw error;
  }

  // --- T2: detectar_firma, T3: extraer ---------------------------------------
  //
  // 🚨 Las dos van en un solo `try` — corregido en code review (task 022 Fase
  // A, hallazgo MEDIUM). Antes, solo T1 (Storage + `leerLibro`) tenía guarda:
  // un error de base de datos aquí dentro (transitorio o no) escapaba sin
  // capturar y la corrida quedaba colgada en `extrayendo`, sin `errorTexto`,
  // indistinguible de una corrida sana en progreso — y encima con
  // `ultimoIntentoEn` ya escrito arriba, así que ni el barrido la habría
  // tocado hasta que venciera el timeout.
  await marcarCorrida(alcance, corridaId, { paso: "detectar_firma" });

  type FilaSinTenant = Omit<FilaRenglon, "organizacionId" | "proyectoId">;
  let todasLasFilas: (FilaSinTenant & { corridaId: string })[];
  let filasGastos: FilaSinTenant[];
  let egresosDeControl: (() => string) | null;
  let etiquetaControl: string;
  let aviso: string | null;

  try {
    const perfilesActivos = await perfilesActivosDe(alcance.organizacionId);
    const deteccion: ResultadoDeteccion = detectarPerfil(libro, perfilesActivos);

    if (!deteccion.reconocido) {
      // Nunca se adivina una columna: la corrida se detiene aquí, con cero
      // renglones escritos, y el motivo queda visible para un humano.
      // `terminadaEn` también aquí (task 026): esta rama sí termina la
      // corrida, igual que la de extracción exitosa, y sin la marca la
      // columna "Terminada" decía "—" para siempre (hallazgo menor del
      // task 022 D, cerrado aquí).
      await marcarCorrida(alcance, corridaId, {
        estado: "en_revision",
        errorTexto: deteccion.motivo,
        terminadaEn: new Date().toISOString(),
      });
      return { ok: false, motivo: deteccion.motivo };
    }

    const perfil = deteccion.perfil;
    await marcarCorrida(alcance, corridaId, { perfilId: perfil.id, paso: "extraer" });

    const semanalManda =
      perfil.nombre === "modelo_financiero_ai" &&
      (await proyectoUsaGastosSemanal(alcance, proyectoId));
    const interpretacion = interpretar(perfil, libro, bytes, semanalManda);
    if (!interpretacion) {
      // Un perfil activo que reconoció el layout pero que este extractor no
      // sabe interpretar sería un hallazgo, no un caso a adivinar.
      const motivo =
        `El perfil detectado ("${perfil.nombre}") no tiene intérprete en este ` +
        `extractor. Implementados: ${INTERPRETES.join(", ")}.`;
      await marcarCorrida(alcance, corridaId, { estado: "error", errorTexto: motivo });
      return { ok: false, motivo };
    }
    const { gastos, ingresos } = interpretacion;
    egresosDeControl = interpretacion.egresosDeControl;
    etiquetaControl = interpretacion.etiquetaControl;
    aviso = interpretacion.aviso;

    filasGastos = gastos.map((r) => comoFilaRenglon(r, "canonico.gastos"));
    const filasIngresos = ingresos.map((r) => comoFilaRenglon(r, "canonico.pagos_recibidos"));

    // 🚨 BRECHA CONOCIDA, no absorbida en silencio: `lib/db/alcance.ts` no
    // tiene una puerta de borrado ("eliminarEn"). Task 009 pedía que el
    // reintento de T3 "borre primero los renglones de la corrida" para no
    // duplicar staging — y sin esa puerta, este borrado usa el cliente crudo,
    // acotado por `corridaId` Y `organizacionId` (defensa doble, igual que
    // `fronteraDeTabla`). Antes de conectar esto a un `/api/ingesta/barrido`
    // real (task 022 Fase C), esto necesita una decisión de verdad: sumar
    // `eliminarEn()` con su propia sección de `pruebas:alcance` y su mutación,
    // o rediseñar el reintento para no depender de borrar (p.ej. superseder en
    // vez de eliminar). No se decide aquí, a propósito.
    await db
      .delete(renglonesInIngesta)
      .where(
        and(
          eq(renglonesInIngesta.corridaId, corridaId),
          eq(renglonesInIngesta.organizacionId, alcance.organizacionId),
        ),
      );

    todasLasFilas = [...filasGastos, ...filasIngresos].map((fila) => ({
      ...fila,
      corridaId,
    }));

    if (todasLasFilas.length > 0) {
      await insertarEn(alcance, renglonesInIngesta, proyectoId, todasLasFilas);
    }
  } catch (error) {
    const motivo = error instanceof Error ? error.message : String(error);
    await marcarCorrida(alcance, corridaId, { estado: "error", errorTexto: motivo });
    return { ok: false, motivo };
  }

  const dudosos = todasLasFilas.filter((f) => f.estado === "propuesto").length;
  const aprobados = todasLasFilas.length - dudosos;

  // --- T4: validar -------------------------------------------------------
  await marcarCorrida(alcance, corridaId, { paso: "validar" });

  let motivoDeValidacion: string | null = aviso;
  if (egresosDeControl) {
    try {
      const egresosTotales = egresosDeControl();
      const sumaStaging = sumarDecimales(
        filasGastos
          .filter((f) => f.estado === "aprobado")
          .map((f) => (f.propuesta as { monto: string }).monto),
      );
      if (sumaStaging !== egresosTotales) {
        motivoDeValidacion =
          `La suma de gastos en staging ($${sumaStaging}) no coincide con ` +
          `${etiquetaControl} ($${egresosTotales}). ` +
          "Puede haber renglones incompletos que no se están contando — revisar antes de promover.";
      }
    } catch (error) {
      motivoDeValidacion = error instanceof Error ? error.message : String(error);
    }
  }

  await marcarCorrida(alcance, corridaId, {
    estado: "en_revision",
    renglonesLeidos: todasLasFilas.length,
    renglonesOk: aprobados,
    renglonesDuda: dudosos,
    errorTexto: motivoDeValidacion,
    terminadaEn: new Date().toISOString(),
  });

  return { ok: true, estado: "en_revision", leidos: todasLasFilas.length, ok_: aprobados, duda: dudosos };
}

// Re-exportado para que quien orqueste (`/api/ingesta/procesar`) no tenga que
// conocer las hojas del ledger de este perfil en particular.
export const HOJAS_LEDGER_MODELO_FINANCIERO_AI = HOJAS_LEDGER;
