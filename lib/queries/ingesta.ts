import "server-only";

import { and, asc, eq, desc, inArray, isNotNull } from "drizzle-orm";
// Relativos y con extensión, no `@/lib/…`: este módulo lo carga
// `lib/pruebas-concurrencia-ingesta.ts` con `node --experimental-strip-types`,
// que no conoce el alias `@/`. Mismo motivo que `lib/queries/expediente.ts`.
import { seleccionarDe, seleccionarEn, type Alcance } from "../db/alcance.ts";
// 🚨 Cliente crudo — ver la excepción en `eslint.config.mjs`. Solo se usa en
// `perfilDeCorrida()`, para leer `ingesta.perfiles_mapeo`: esa tabla no tiene
// `proyecto_id` (no es `TablaAcotable`), así que ninguna de las seis puertas
// la alcanza. Acotada a mano por `organizacion_id = alcance.organizacionId`,
// y el `perfilId` que recibe siempre sale de una corrida que `corridaPorId()`
// ya verificó en el alcance del llamador — nunca de un parámetro de ruta.
import { db } from "../db/index.ts";
import {
  corridasInIngesta,
  documentosInIngesta,
  perfilesMapeoInIngesta,
  renglonesInIngesta,
  vTotalesDeCorridaInLectura,
} from "../db/schema.ts";
import { numero } from "./convertir.ts";
import type { ModuloCarga } from "../carga.ts";
import { exigirId } from "./exigir.ts";

/**
 * Las consultas de la zona de carga — task 022 Fase B.
 *
 * `ingesta.corridas` y `ingesta.documentos` son **tablas**, no vistas de
 * `lectura`, así que entran por `seleccionarEn()` y no por `seleccionarDe()` —
 * el mismo caso que ya cubre `lib/queries/expediente.ts`, y de los pocos usos
 * legítimos de esa puerta (su propio docstring ya lo anticipa: "y en su
 * momento las corridas de ingesta").
 *
 * **Dos `seleccionarEn()` en vez de un `join` crudo**, igual que
 * `corridaConDocumento()` en `lib/ingesta/extractor.ts` y por la misma razón:
 * es un viaje más a la base, pero mantiene este archivo fuera de la lista de
 * excepciones de `eslint.config.mjs` — para cuando se llega aquí ya se
 * resolvió un `Alcance` por las puertas normales, así que no hay motivo para
 * escribir `db.select().from(a).join(b)` a mano.
 */

export type EstadoCorrida = typeof corridasInIngesta.$inferSelect["estado"];

/** Una corrida con lo que hace falta de su documento para pintarla. */
export type CorridaConDocumento = {
  id: string;
  documentoId: string;
  perfilId: string | null;
  nombreArchivo: string;
  modulo: ModuloCarga | null;
  estado: EstadoCorrida;
  paso: string | null;
  renglonesLeidos: number;
  renglonesOk: number;
  renglonesDuda: number;
  errorTexto: string | null;
  iniciadaEn: string;
  terminadaEn: string | null;
  promovidaEn: string | null;
  intentos: number;
  /** `documento` = carga libre leída por un modelo (task 062); `hoja` = Excel con perfil. */
  modo: "hoja" | "documento";
  /** Lo que el agente entendió (task 062). Staging; se lee con `lib/documentos-libres/interpretar.ts`. */
  interpretacion: unknown;
  modelo: string | null;
};

function comoCorridaConDocumento(
  corrida: typeof corridasInIngesta.$inferSelect,
  documento: typeof documentosInIngesta.$inferSelect | undefined,
): CorridaConDocumento {
  return {
    id: exigirId(corrida.id, "corridas.id"),
    documentoId: corrida.documentoId,
    perfilId: corrida.perfilId,
    // Sin documento no hay nombre que mostrar — no debería pasar (la FK lo
    // impide), pero una corrida huérfana no tiene por qué tumbar toda la
    // tabla de corridas recientes por un `undefined.nombreArchivo`.
    nombreArchivo: documento?.nombreArchivo ?? "(archivo no encontrado)",
    modulo: (documento?.modulo as ModuloCarga | null) ?? null,
    estado: corrida.estado,
    paso: corrida.paso,
    renglonesLeidos: corrida.renglonesLeidos,
    renglonesOk: corrida.renglonesOk,
    renglonesDuda: corrida.renglonesDuda,
    errorTexto: corrida.errorTexto,
    iniciadaEn: corrida.iniciadaEn,
    terminadaEn: corrida.terminadaEn,
    promovidaEn: corrida.promovidaEn,
    intentos: corrida.intentos,
    modo: corrida.modo === "documento" ? "documento" : "hoja",
    interpretacion: corrida.interpretacion,
    modelo: corrida.modelo,
  };
}

/** Los documentos de una lista de corridas, indexados por `documentoId`. */
async function documentosDe(
  alcance: Alcance,
  corridas: readonly (typeof corridasInIngesta.$inferSelect)[],
): Promise<Map<string, typeof documentosInIngesta.$inferSelect>> {
  if (corridas.length === 0) return new Map();

  const documentos = await seleccionarEn(
    alcance,
    documentosInIngesta,
    inArray(
      documentosInIngesta.id,
      corridas.map((c) => c.documentoId),
    ),
  );

  return new Map(documentos.map((d) => [d.id, d]));
}

/**
 * Las corridas más recientes de un proyecto, con su documento — para la tabla
 * de corridas recientes y para calcular el estado de cada tarjeta de módulo.
 */
export async function corridasRecientes(
  alcance: Alcance,
  proyectoId: string,
  limite = 20,
): Promise<CorridaConDocumento[]> {
  const corridas = await seleccionarEn(
    alcance,
    corridasInIngesta,
    eq(corridasInIngesta.proyectoId, proyectoId),
  )
    .orderBy(desc(corridasInIngesta.iniciadaEn))
    .limit(limite);

  const documentos = await documentosDe(alcance, corridas);

  return corridas.map((corrida) =>
    comoCorridaConDocumento(corrida, documentos.get(corrida.documentoId)),
  );
}

/** Una corrida puntual — la usa el polling del estado desde el cliente. */
export async function corridaPorId(
  alcance: Alcance,
  proyectoId: string,
  corridaId: string,
): Promise<CorridaConDocumento | null> {
  const [corrida] = await seleccionarEn(
    alcance,
    corridasInIngesta,
    and(
      eq(corridasInIngesta.id, corridaId),
      eq(corridasInIngesta.proyectoId, proyectoId),
    ),
  );
  if (!corrida) return null;

  const documentos = await documentosDe(alcance, [corrida]);
  return comoCorridaConDocumento(corrida, documentos.get(corrida.documentoId));
}

export type DocumentoDuplicado = {
  documentoId: string;
  proyectoId: string;
  nombreArchivo: string;
  subidoEn: string;
  /** `null` si el documento existe pero, por lo que sea, no llegó a tener corrida. */
  corridaId: string | null;
};

/**
 * ¿Ya existe un documento con este hash, en cualquier proyecto que el usuario
 * alcance? El candado de archivo de `subirDocumento()`.
 *
 * ---------------------------------------------------------------------------
 * Por qué NO se acota a un solo proyecto
 * ---------------------------------------------------------------------------
 * `documentos_hash_uk` es único por **organización**, no por proyecto
 * (`(organizacion_id, hash_sha256)`, migración 014) — a propósito, es lo
 * mismo que impide procesar el mismo archivo dos veces sin importar a qué
 * proyecto se suba. Acotar esta consulta a un solo proyecto la volvería más
 * estricta que la restricción real de la base: encontraría "no hay
 * duplicado" y `insertarEn()` reventaría de todos modos con la violación del
 * índice único, con un error de Postgres crudo en vez de un mensaje que se
 * entienda. `seleccionarEn()` ya acota a `alcance.proyectoIds` — todos los
 * proyectos que el usuario alcanza, que es la misma granularidad que puede
 * ver — así que el caso que se le escapa (el original vive en un proyecto
 * fuera de su alcance) lo cierra `subirDocumento()` atrapando la violación
 * del índice único en el `insert`, no esta consulta.
 */
export async function documentoDuplicado(
  alcance: Alcance,
  hashSha256: string,
): Promise<DocumentoDuplicado | null> {
  const [documento] = await seleccionarEn(
    alcance,
    documentosInIngesta,
    eq(documentosInIngesta.hashSha256, hashSha256),
  );
  if (!documento) return null;

  const [corridaPrevia] = await seleccionarEn(
    alcance,
    corridasInIngesta,
    eq(corridasInIngesta.documentoId, documento.id),
  )
    .orderBy(desc(corridasInIngesta.iniciadaEn))
    .limit(1);

  return {
    documentoId: exigirId(documento.id, "documentos.id"),
    proyectoId: documento.proyectoId,
    nombreArchivo: documento.nombreArchivo,
    subidoEn: documento.subidoEn,
    corridaId: corridaPrevia?.id ?? null,
  };
}

export type EstadoRenglon =
  | "propuesto"
  | "aprobado"
  | "corregido"
  | "descartado"
  | "promovido";

/** Un renglón de staging — task 022 Fase D. */
export type RenglonIngesta = {
  id: string;
  hoja: string | null;
  fila: number | null;
  crudo: Record<string, unknown>;
  /**
   * `ingesta.renglones.propuesta` es `not null` — un renglón incompleto no
   * llega con `null`, llega con `{}` (`lib/ingesta/extractor.ts`:
   * `propuesta: renglon.propuesta ?? {}`). Un objeto vacío sigue siendo
   * "no hay propuesta todavía"; quien lo consuma compara `Object.keys(...)
   * .length`, no la verdad del objeto — `{}` es verdadero en JavaScript.
   */
  propuesta: Record<string, unknown>;
  destino: string;
  businessKey: string | null;
  /** `null` cuando el renglón ya no está en `propuesto` — ver el docstring de `ingesta.renglones.confianza`. */
  confianza: string | null;
  estado: EstadoRenglon;
  motivoDuda: string | null;
};

function comoRenglonIngesta(
  fila: typeof renglonesInIngesta.$inferSelect,
): RenglonIngesta {
  return {
    id: exigirId(fila.id, "renglones.id"),
    hoja: fila.hoja,
    fila: fila.fila,
    crudo: fila.crudo as Record<string, unknown>,
    propuesta: fila.propuesta as Record<string, unknown>,
    destino: fila.destino,
    businessKey: fila.businessKey,
    confianza: fila.confianza,
    estado: fila.estado as EstadoRenglon,
    motivoDuda: fila.motivoDuda,
  };
}

/**
 * Todos los renglones de una corrida, en el orden en que aparecen en el
 * archivo de origen — task 022 Fase D.1. La pantalla de la corrida separa
 * dudosos de los que cuadran filtrando en memoria por `estado`, no con dos
 * consultas: son cuando mucho un par de miles de filas, y una sola consulta
 * evita que las dos listas se desincronicen si un renglón cambia de estado
 * entre una llamada y la otra.
 */
export async function renglonesDeCorrida(
  alcance: Alcance,
  proyectoId: string,
  corridaId: string,
): Promise<RenglonIngesta[]> {
  const filas = await seleccionarEn(
    alcance,
    renglonesInIngesta,
    and(
      eq(renglonesInIngesta.corridaId, corridaId),
      eq(renglonesInIngesta.proyectoId, proyectoId),
    ),
  ).orderBy(asc(renglonesInIngesta.fila));

  return filas.map(comoRenglonIngesta);
}

/** Nombre y versión del perfil que interpretó una corrida — solo para mostrarlo. */
export async function perfilDeCorrida(
  alcance: Alcance,
  perfilId: string | null,
): Promise<{ nombre: string; version: number } | null> {
  if (!perfilId) return null;

  const [perfil] = await db
    .select({
      nombre: perfilesMapeoInIngesta.nombre,
      version: perfilesMapeoInIngesta.version,
    })
    .from(perfilesMapeoInIngesta)
    .where(
      and(
        eq(perfilesMapeoInIngesta.id, perfilId),
        eq(perfilesMapeoInIngesta.organizacionId, alcance.organizacionId),
      ),
    );

  return perfil ?? null;
}

export type TotalDeCorrida = {
  hoja: string | null;
  destino: string;
  /** Renglones que cuentan: todo menos `descartado`. */
  renglones: number;
  /** Suma de `propuesta->>monto` de los que cuentan, hecha por Postgres. */
  monto: number;
  /** De los que cuentan, cuántos no traen un monto numérico (propuesta vacía incluida). */
  sinMonto: number;
  /** De los que cuentan, cuántos siguen `propuesto` (dudosos sin resolver). */
  pendientes: number;
  descartados: number;
};

/**
 * Total por hoja de una corrida — task 029, sobre `lectura.v_totales_de_corrida`
 * (migración 029, rehecha en la 031 tras el code review: un renglón por
 * (hoja, destino), con lo que cuenta ya sumado por Postgres — regla 2).
 *
 * Pasa por `seleccionarDe()` como toda vista de `lectura`: la frontera de
 * proyecto va por dentro, y el filtro por `corridaId` es solo eso, un filtro.
 */
export async function totalesDeCorrida(
  alcance: Alcance,
  proyectoId: string,
  corridaId: string,
): Promise<TotalDeCorrida[]> {
  const filas = await seleccionarDe(
    alcance,
    vTotalesDeCorridaInLectura,
    eq(vTotalesDeCorridaInLectura.proyectoId, proyectoId),
    eq(vTotalesDeCorridaInLectura.corridaId, corridaId),
  ).orderBy(asc(vTotalesDeCorridaInLectura.hoja));

  return filas.map((fila) => ({
    hoja: fila.hoja,
    destino: exigirId(fila.destino, "v_totales_de_corrida.destino"),
    renglones: numero(fila.renglones),
    monto: numero(fila.monto),
    sinMonto: numero(fila.sinMonto),
    pendientes: numero(fila.pendientes),
    descartados: numero(fila.descartados),
  }));
}

/**
 * La fecha de la corrida promovida más reciente del proyecto, o `null` si
 * ninguna se ha promovido — el "Actualizado {fecha}" del encabezado del
 * resumen (task 033). `ingesta.corridas` es tabla, no vista de `lectura`, así
 * que entra por `seleccionarEn()` como el resto de este archivo.
 */
export async function ultimaPromocion(
  alcance: Alcance,
  proyectoId: string,
): Promise<string | null> {
  const [corrida] = await seleccionarEn(
    alcance,
    corridasInIngesta,
    and(
      eq(corridasInIngesta.proyectoId, proyectoId),
      isNotNull(corridasInIngesta.promovidaEn),
    ),
  )
    .orderBy(desc(corridasInIngesta.promovidaEn))
    .limit(1);

  return corrida?.promovidaEn ?? null;
}
