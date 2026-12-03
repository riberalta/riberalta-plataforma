"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import {
  esModuloCarga,
  INFO_MODULOS_CARGA,
  puedeDescartarse,
  rutaDeStorageIngesta,
  validarArchivoDeCarga,
} from "@/lib/carga";
import { actualizarEn, exigirRolQueEscribe, insertarEn, seleccionarEn } from "@/lib/db/alcance";
import { corridasInIngesta, documentosInIngesta, renglonesInIngesta } from "@/lib/db/schema";
import { validarPropuestaCorregida } from "@/lib/ingesta/edicion-renglon";
import { formatoDe } from "@/lib/ingesta/formato";
import {
  promoverCorridaSql,
  simularCorrida,
  type ConteosPromocion,
  type ResultadoSimulacion,
} from "@/lib/ingesta/promocion";
import { nombreSeguro } from "@/lib/expediente";
import { todosUuid } from "@/lib/ids";
import {
  corridaPorId,
  documentoDuplicado,
  type CorridaConDocumento,
} from "@/lib/queries/ingesta";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { dispararProcesamiento } from "@/lib/ingesta/disparar";
import { crearClienteServicio } from "@/lib/supabase/server";
import { organizacionPermiteEditar } from "@/lib/permisos";
import { requiereSesion } from "@/lib/usuario";

/**
 * La zona de carga — task 022 Fase B.
 *
 * `subirDocumento()` sigue el patrón de `app/actions/expediente.ts::
 * subirAlExpediente()`: sesión y alcance primero (sin RLS, es la frontera),
 * el proyecto existe y está en el alcance, el archivo es aceptable, Storage
 * con `service_role` **solo después** de comprobar lo anterior y **antes**
 * de escribir la fila, y la escritura por `insertarEn()`, que exige el rol
 * que escribe por dentro.
 *
 * ---------------------------------------------------------------------------
 * El candado de archivo: por hash, no por nombre
 * ---------------------------------------------------------------------------
 * Antes de subir nada a Storage se calcula el SHA-256 y se busca en
 * `documentoDuplicado()`. Si ya existe, no se sube ni se crea nada nuevo —se
 * devuelve la corrida que ya salió de ese archivo, y la pantalla decide qué
 * decir ("Es byte por byte el mismo archivo, así que no se vuelve a
 * procesar", task 009 §9). El índice único de la base
 * (`documentos_hash_uk`, por organización) es la red de seguridad para el
 * caso que esta consulta no puede ver —el original vive en un proyecto fuera
 * del alcance de quien sube ahora—: ver el `catch` de más abajo.
 *
 * ---------------------------------------------------------------------------
 * No espera a que la corrida termine
 * ---------------------------------------------------------------------------
 * Dispara `/api/ingesta/procesar` con `after()` de `next/server`: el archivo
 * ya quedó en Storage y la corrida ya quedó en `pendiente` cuando esta acción
 * responde, así que el usuario ve la pantalla de inmediato y el polling del
 * cliente (Fase B.4) toma el estado de ahí en adelante. `after()` y no un
 * `fetch()` suelto sin `await`: en un runtime serverless, la función puede
 * congelarse en cuanto la respuesta sale, y un `fetch` sin terminar en ese
 * instante nunca llega a mandarse. `after()` extiende la invocación hasta que
 * la promesa de adentro se resuelve, sin bloquear la respuesta al usuario.
 *
 * Si el disparo directo falla por lo que sea —`NEXT_PUBLIC_APP_URL` sin
 * configurar, la ruta caída— el sistema no se queda colgado: la corrida sigue
 * en `pendiente` con `ultimo_intento_en` nulo, y el barrido de `pg_cron` la
 * toma en su siguiente vuelta (`corridas_barrido_idx` trata `null` como
 * "nunca se intentó", sin mínimo de antigüedad). El disparo directo es una
 * mejora de qué tan rápido se entera el usuario, no el único camino.
 */

const BUCKET = "ingesta";

export type ResultadoSubida =
  | { ok: true; corridaId: string; duplicado: false }
  | { ok: true; corridaId: string | null; duplicado: true; nombreArchivo: string }
  | { ok: false; mensaje: string };

function fallo(contexto: string, error: unknown): ResultadoSubida {
  console.error(`[ingesta] ${contexto}`, error);
  return {
    ok: false,
    mensaje: "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos.",
  };
}

/**
 * ¿El error es la violación 23505 de `documentos_hash_uk`?
 *
 * 🚨 **Bug real, encontrado en code review — hay que mirar `.cause`, no
 * `.code` a secas.** `insertarEn()` pasa por `db.insert().values().returning()`
 * de Drizzle, que envuelve cualquier error del driver en un
 * `DrizzleQueryError` y deja el `PostgresError` original en `.cause`, no en
 * el objeto de nivel superior — medido contra `drizzle-orm` 0.45.2
 * reproduciendo la violación de verdad: `"code" in error` da `false`, y
 * `error.cause?.code` da `"23505"`. La primera versión de esta función
 * comprobaba `error.code` y **nunca disparaba**, así que el catch que este
 * archivo describe como su razón de ser —el original vive en un proyecto
 * fuera del alcance de quien sube ahora— caía siempre al `else` genérico:
 * el usuario reintentaba el mismo archivo indefinidamente sin que nada le
 * dijera que ya estaba cargado. Mismo bug, mismo fix, que ya tiene
 * `app/actions/obra.ts::esContratoDuplicado()` — el regex sobre el mensaje
 * es la misma red de seguridad que usa aquella función, por si algún día el
 * error llega sin pasar por el envoltorio de Drizzle.
 */
function esViolacionDeHashDuplicado(error: unknown): boolean {
  const e = error as { message?: string; cause?: { message?: string; code?: string } };
  if (e?.cause?.code === "23505") return true;

  return /documentos_hash_uk|duplicate key/i.test(
    `${e?.message ?? ""} ${e?.cause?.message ?? ""}`,
  );
}

/**
 * Sube un archivo a un módulo de la zona de carga y arranca su corrida.
 */
export async function subirDocumento(
  _estadoPrevio: ResultadoSubida | null,
  datos: FormData,
): Promise<ResultadoSubida> {
  const { perfil: usuario, alcance } = await requiereSesion();

  const proyectoId = String(datos.get("proyectoId") ?? "");
  const moduloCrudo = String(datos.get("modulo") ?? "");
  const archivo = datos.get("archivo");

  if (!proyectoId || !moduloCrudo) {
    return { ok: false, mensaje: "Falta el proyecto o el módulo." };
  }
  if (!todosUuid(proyectoId)) {
    return { ok: false, mensaje: "Ese proyecto no existe." };
  }
  if (!esModuloCarga(moduloCrudo)) {
    return { ok: false, mensaje: "Ese módulo no existe." };
  }
  const infoModulo = INFO_MODULOS_CARGA.find((m) => m.modulo === moduloCrudo);
  if (!infoModulo?.disponible) {
    return {
      ok: false,
      mensaje: `${infoModulo?.etiqueta ?? "Este módulo"} todavía no tiene ingesta automática.`,
    };
  }
  if (!(archivo instanceof File)) {
    return { ok: false, mensaje: "No llegó ningún archivo." };
  }

  const validacion = validarArchivoDeCarga(archivo.name, archivo.size);
  if (!validacion.ok) return { ok: false, mensaje: validacion.mensaje };

  // El proyecto tiene que existir y estar en el alcance. `proyectosVisibles`
  // ya pide las dos cosas, igual que `unidadDeVenta` en el expediente.
  const proyectos = await proyectosVisibles(alcance);
  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) {
    return {
      ok: false,
      mensaje: "Ese proyecto no existe o está fuera de los proyectos que alcanzas.",
    };
  }

  const formato = formatoDe(archivo.name);
  if (!formato) {
    // No debería pasar: `validarArchivoDeCarga` ya comprobó la extensión con
    // la misma `formatoDe()`. Defensivo porque de aquí en adelante `formato`
    // se usa para armar la ruta de Storage.
    return { ok: false, mensaje: "Formato no reconocido." };
  }

  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const hashSha256 = createHash("sha256").update(bytes).digest("hex");

  // --- El candado de archivo ------------------------------------------------
  const previo = await documentoDuplicado(alcance, hashSha256);
  if (previo) {
    return {
      ok: true,
      duplicado: true,
      corridaId: previo.corridaId,
      nombreArchivo: previo.nombreArchivo,
    };
  }

  const documentoId = crypto.randomUUID();
  const ruta = rutaDeStorageIngesta(proyectoId, documentoId, formato);

  const supabase = await crearClienteServicio();

  const { error: errorSubida } = await supabase.storage.from(BUCKET).upload(ruta, bytes, {
    contentType: archivo.type || "application/octet-stream",
    upsert: false,
  });
  if (errorSubida) {
    return { ok: false, mensaje: `No se pudo subir: ${errorSubida.message}` };
  }

  try {
    await insertarEn(alcance, documentosInIngesta, proyectoId, {
      id: documentoId,
      tipo: "excel",
      nombreArchivo: nombreSeguro(archivo.name),
      rutaStorage: ruta,
      hashSha256,
      bytes: archivo.size,
      subidoPor: usuario.id,
      modulo: moduloCrudo,
      metadata: { origen: "carga" },
    });
  } catch (error) {
    await supabase.storage.from(BUCKET).remove([ruta]);
    if (esViolacionDeHashDuplicado(error)) {
      // La consulta de arriba no lo vio porque el original vive fuera del
      // alcance de este usuario — ver el docstring del archivo. El índice
      // único es la red de seguridad, no un caso que se espere seguido.
      return {
        ok: true,
        duplicado: true,
        corridaId: null,
        nombreArchivo: archivo.name,
      };
    }
    return fallo(`insertar el documento ${documentoId}`, error);
  }

  const corridaId = crypto.randomUUID();
  try {
    await insertarEn(alcance, corridasInIngesta, proyectoId, {
      id: corridaId,
      documentoId,
      estado: "pendiente",
    });
  } catch (error) {
    // Sin puerta de borrado (`eliminarEn()` no existe — ver la brecha
    // documentada en `lib/ingesta/extractor.ts`), el documento queda
    // huérfano: sin corrida, invisible en la tabla de corridas recientes y
    // sin ningún hecho financiero colgando de él. Es un renglón de más en
    // `ingesta.documentos`, no una promesa rota — la alternativa sería un
    // `db.delete()` crudo solo para este caso de error, que multiplica la
    // superficie de la brecha en vez de contenerla.
    return fallo(`crear la corrida del documento ${documentoId}`, error);
  }

  dispararProcesamiento(corridaId);

  revalidatePath(`/proyectos/${proyectoId}/carga`);
  return { ok: true, corridaId, duplicado: false };
}

export type ResultadoReencolar = { ok: true } | { ok: false; mensaje: string };

/**
 * El botón "Reintentar" de una corrida en `error` — task 009 §8.
 *
 * Solo reencola: no toca `ingesta.renglones` ni ningún hecho de `canonico`.
 * Volver a `pendiente` con `error_texto` limpio es todo lo que hace falta
 * para que `procesarCorrida()` la vuelva a intentar la próxima vez que se
 * dispare, gane o no la carrera de `reclamarCorrida()`.
 */
export async function reencolarCorrida(
  proyectoId: string,
  corridaId: string,
): Promise<ResultadoReencolar> {
  const { alcance } = await requiereSesion();

  if (!todosUuid(proyectoId, corridaId)) {
    return { ok: false, mensaje: "Esa corrida no existe." };
  }

  const corrida = await corridaPorId(alcance, proyectoId, corridaId);
  if (!corrida) {
    return { ok: false, mensaje: "Esa corrida no existe o está fuera de los proyectos que alcanzas." };
  }
  if (corrida.estado !== "error") {
    return { ok: false, mensaje: "Esa corrida no está en error; no hay nada que reintentar." };
  }

  try {
    await actualizarEn(
      alcance,
      corridasInIngesta,
      { estado: "pendiente", errorTexto: null },
      and(eq(corridasInIngesta.id, corridaId), eq(corridasInIngesta.proyectoId, proyectoId)),
    );
  } catch (error) {
    console.error(`[ingesta] reencolarCorrida ${corridaId}`, error);
    return { ok: false, mensaje: "No se pudo reintentar. Vuelve a intentarlo; si sigue, avísanos." };
  }

  dispararProcesamiento(corridaId);

  revalidatePath(`/proyectos/${proyectoId}/carga`);
  return { ok: true };
}

/**
 * "Descartar" una corrida — task 026 Fase 1.
 *
 * La lleva a `rechazada` y ya. **No borra nada**: el documento sigue en
 * Storage y en `ingesta.documentos`, la corrida conserva su `error_texto`,
 * y sus renglones (si los tuvo) se quedan con el estado que tenían, ligados
 * a una corrida rechazada. Es un cierre administrativo, no una reversa.
 *
 * Existe porque hasta este task no había forma de cerrar desde la interfaz
 * una corrida que quedó esperando a un humano: la única salida era SQL a
 * mano contra producción, y mientras tanto `ultimaCorridaPorModulo()` la
 * seguía tratando como "la última corrida de Gastos" — con el diálogo de
 * layout reabriéndose en cada visita a `/carga`.
 *
 * Qué se puede descartar lo decide `lib/carga.ts::puedeDescartarse()`, no
 * esta acción: la misma regla que pinta el botón es la que se aplica aquí,
 * escrita una sola vez. Mismo patrón que `reencolarCorrida()`: sesión y
 * alcance, uuids, la corrida en el alcance, el estado, y `actualizarEn()`
 * que exige el rol que escribe por dentro.
 */
export async function descartarCorrida(
  proyectoId: string,
  corridaId: string,
): Promise<ResultadoReencolar> {
  const { alcance } = await requiereSesion();

  if (!todosUuid(proyectoId, corridaId)) {
    return { ok: false, mensaje: "Esa corrida no existe." };
  }

  const corrida = await corridaPorId(alcance, proyectoId, corridaId);
  if (!corrida) {
    return { ok: false, mensaje: "Esa corrida no existe o está fuera de los proyectos que alcanzas." };
  }
  if (!puedeDescartarse(corrida)) {
    return {
      ok: false,
      mensaje:
        corrida.estado === "promovida"
          ? "Esa corrida ya se promovió; lo que escribió en el proyecto no se descarta desde aquí."
          : corrida.estado === "rechazada"
            ? "Esa corrida ya estaba descartada."
            : "Esa corrida todavía se está procesando; espera a que termine.",
    };
  }

  try {
    const escritas = await actualizarEn(
      alcance,
      corridasInIngesta,
      { estado: "rechazada", terminadaEn: new Date().toISOString() },
      and(
        eq(corridasInIngesta.id, corridaId),
        eq(corridasInIngesta.proyectoId, proyectoId),
        // Candado contra la carrera con el extractor: si entre `corridaPorId()`
        // y este `update` la corrida cambió de estado, no se toca.
        inArray(corridasInIngesta.estado, ["en_revision", "error"]),
      ),
    );
    if (escritas.length === 0) {
      return { ok: false, mensaje: "La corrida cambió de estado mientras la descartabas. Recarga y vuelve a verla." };
    }
  } catch (error) {
    console.error(`[ingesta] descartarCorrida ${corridaId}`, error);
    return { ok: false, mensaje: "No se pudo descartar. Vuelve a intentarlo; si sigue, avísanos." };
  }

  revalidatePath(`/proyectos/${proyectoId}/carga`);
  revalidatePath(`/proyectos/${proyectoId}/carga/${corridaId}`);
  return { ok: true };
}

/**
 * El estado de una corrida, para el polling del cliente — task 022 B.4.
 *
 * No es un endpoint público: sigue pidiendo sesión y alcance como cualquier
 * otra acción, así que un usuario solo puede consultar corridas de sus
 * propios proyectos. Es de solo lectura — no hay razón para que una Server
 * Action de consulta viva en su propia ruta HTTP (`app/api/`); el mismo
 * mecanismo que ya usa el resto del producto para leer datos del servidor
 * sirve igual para esto, y es lo que llama `useEstadoCorrida()`
 * (`components/carga/usar-estado-corrida.ts`) cada 3 segundos.
 *
 * `null` cubre dos casos que el cliente no necesita distinguir: la corrida no
 * existe, o existe pero quedó fuera del alcance de quien pregunta (un
 * proyecto del que se le quitó acceso a media sesión). Ninguno de los dos es
 * un error del polling — simplemente no hay nada nuevo que mostrar.
 */
export async function consultarEstadoCorrida(
  proyectoId: string,
  corridaId: string,
): Promise<CorridaConDocumento | null> {
  const { alcance } = await requiereSesion();
  if (!todosUuid(proyectoId, corridaId)) return null;
  const corrida = await corridaPorId(alcance, proyectoId, corridaId);
  // Task 062 (review): lo que el agente entendió de un contrato no viaja a
  // quien no opera; el polling solo necesita el estado.
  if (corrida && !organizacionPermiteEditar(alcance.rolOrganizacion)) return { ...corrida, interpretacion: null };
  return corrida;
}

// -----------------------------------------------------------------------------
// La bandeja de revisión — task 022 Fase D
// -----------------------------------------------------------------------------
// Aprobar/corregir/descartar pasan por `actualizarEn()`, que ya exige el rol
// que escribe y acota por alcance — el mismo candado que usa todo lo demás
// del producto. `simularPromocion()`/`promoverCorrida()` llaman a las
// funciones SQL de `lib/ingesta/promocion.ts` directo, así que llaman a
// `exigirRolQueEscribe()` a mano: no heredan el candado de `actualizarEn()`
// porque no pasan por ahí. Ver el encabezado de ese módulo y de
// `db/026_promocion_y_simulacion.sql`.

export type ResultadoRevision = { ok: true } | { ok: false; mensaje: string };

/** Confirma que la corrida existe, está en el alcance, y devuelve el error homogéneo si no. */
async function corridaEnAlcance(
  alcance: Awaited<ReturnType<typeof requiereSesion>>["alcance"],
  proyectoId: string,
  corridaId: string,
): Promise<CorridaConDocumento | null> {
  if (!todosUuid(proyectoId, corridaId)) return null;
  return corridaPorId(alcance, proyectoId, corridaId);
}

function fallaRevision(contexto: string, error: unknown): ResultadoRevision {
  console.error(`[ingesta] ${contexto}`, error);
  return {
    ok: false,
    mensaje: "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos.",
  };
}

export async function aprobarRenglon(
  proyectoId: string,
  corridaId: string,
  renglonId: string,
): Promise<ResultadoRevision> {
  const { perfil: usuario, alcance } = await requiereSesion();
  if (!todosUuid(renglonId)) return { ok: false, mensaje: "Ese renglón no existe." };

  const corrida = await corridaEnAlcance(alcance, proyectoId, corridaId);
  if (!corrida) return { ok: false, mensaje: "Esa corrida no existe o está fuera de tu alcance." };
  // Task 026 (code review, HIGH): los renglones solo se editan mientras la
  // corrida sigue en revisión. Una `rechazada` o `promovida` ya cerró — sin
  // esto, la bandeja de una corrida descartada seguía aceptando cambios.
  if (corrida.estado !== "en_revision") {
    return { ok: false, mensaje: "Esa corrida ya no está en revisión; sus renglones no se editan." };
  }
  // Task 062 (review): un documento se decide completo en "Corrige o decide";
  // aprobar o descartar un pago suelto se saltaría sus dudas o truncaría el plan.
  if (corrida.modo === "documento") {
    return { ok: false, mensaje: "Los renglones de un documento se corrigen desde su pantalla, no uno por uno." };
  }

  try {
    const escritos = await actualizarEn(
      alcance,
      renglonesInIngesta,
      { estado: "aprobado", revisadoPor: usuario.id, revisadoEn: new Date().toISOString() },
      and(
        eq(renglonesInIngesta.id, renglonId),
        eq(renglonesInIngesta.corridaId, corridaId),
        eq(renglonesInIngesta.estado, "propuesto"),
      ),
    );
    if (escritos.length === 0) {
      return { ok: false, mensaje: "Ese renglón ya no está pendiente de revisión." };
    }
  } catch (error) {
    return fallaRevision(`aprobarRenglon ${renglonId}`, error);
  }

  revalidatePath(`/proyectos/${proyectoId}/carga/${corridaId}`);
  return { ok: true };
}

/** Aprobar en lote los renglones que comparten motivo — task 010 §"aprobar en bloque". */
export async function aprobarLote(
  proyectoId: string,
  corridaId: string,
  renglonIds: readonly string[],
): Promise<ResultadoRevision> {
  const { perfil: usuario, alcance } = await requiereSesion();
  if (renglonIds.length === 0) return { ok: true };
  if (!todosUuid(...renglonIds)) return { ok: false, mensaje: "Alguno de esos renglones no existe." };

  const corrida = await corridaEnAlcance(alcance, proyectoId, corridaId);
  if (!corrida) return { ok: false, mensaje: "Esa corrida no existe o está fuera de tu alcance." };
  // Task 026 (code review, HIGH): los renglones solo se editan mientras la
  // corrida sigue en revisión. Una `rechazada` o `promovida` ya cerró — sin
  // esto, la bandeja de una corrida descartada seguía aceptando cambios.
  if (corrida.estado !== "en_revision") {
    return { ok: false, mensaje: "Esa corrida ya no está en revisión; sus renglones no se editan." };
  }
  // Task 062 (review): un documento se decide completo en "Corrige o decide";
  // aprobar o descartar un pago suelto se saltaría sus dudas o truncaría el plan.
  if (corrida.modo === "documento") {
    return { ok: false, mensaje: "Los renglones de un documento se corrigen desde su pantalla, no uno por uno." };
  }

  try {
    await actualizarEn(
      alcance,
      renglonesInIngesta,
      { estado: "aprobado", revisadoPor: usuario.id, revisadoEn: new Date().toISOString() },
      and(
        inArray(renglonesInIngesta.id, [...renglonIds]),
        eq(renglonesInIngesta.corridaId, corridaId),
        eq(renglonesInIngesta.estado, "propuesto"),
      ),
    );
  } catch (error) {
    return fallaRevision(`aprobarLote ${corridaId}`, error);
  }

  revalidatePath(`/proyectos/${proyectoId}/carga/${corridaId}`);
  return { ok: true };
}

export async function descartarRenglon(
  proyectoId: string,
  corridaId: string,
  renglonId: string,
): Promise<ResultadoRevision> {
  const { perfil: usuario, alcance } = await requiereSesion();
  if (!todosUuid(renglonId)) return { ok: false, mensaje: "Ese renglón no existe." };

  const corrida = await corridaEnAlcance(alcance, proyectoId, corridaId);
  if (!corrida) return { ok: false, mensaje: "Esa corrida no existe o está fuera de tu alcance." };
  // Task 026 (code review, HIGH): los renglones solo se editan mientras la
  // corrida sigue en revisión. Una `rechazada` o `promovida` ya cerró — sin
  // esto, la bandeja de una corrida descartada seguía aceptando cambios.
  if (corrida.estado !== "en_revision") {
    return { ok: false, mensaje: "Esa corrida ya no está en revisión; sus renglones no se editan." };
  }
  // Task 062 (review): un documento se decide completo en "Corrige o decide";
  // aprobar o descartar un pago suelto se saltaría sus dudas o truncaría el plan.
  if (corrida.modo === "documento") {
    return { ok: false, mensaje: "Los renglones de un documento se corrigen desde su pantalla, no uno por uno." };
  }

  try {
    const escritos = await actualizarEn(
      alcance,
      renglonesInIngesta,
      { estado: "descartado", revisadoPor: usuario.id, revisadoEn: new Date().toISOString() },
      and(
        eq(renglonesInIngesta.id, renglonId),
        eq(renglonesInIngesta.corridaId, corridaId),
        eq(renglonesInIngesta.estado, "propuesto"),
      ),
    );
    if (escritos.length === 0) {
      return { ok: false, mensaje: "Ese renglón ya no está pendiente de revisión." };
    }
  } catch (error) {
    return fallaRevision(`descartarRenglon ${renglonId}`, error);
  }

  revalidatePath(`/proyectos/${proyectoId}/carga/${corridaId}`);
  return { ok: true };
}

/**
 * Corrige la propuesta de un renglón dudoso y lo marca `corregido` — task
 * 010 §"editar la propuesta antes de aprobar". `validarPropuestaCorregida()`
 * decide la forma exacta según `destino`; ver su docstring para lo que NO
 * cubre (re-ruteo de destino).
 */
export async function corregirRenglon(
  proyectoId: string,
  corridaId: string,
  renglonId: string,
  destino: string,
  datos: FormData,
): Promise<ResultadoRevision> {
  const { perfil: usuario, alcance } = await requiereSesion();
  if (!todosUuid(renglonId)) return { ok: false, mensaje: "Ese renglón no existe." };

  const corrida = await corridaEnAlcance(alcance, proyectoId, corridaId);
  if (!corrida) return { ok: false, mensaje: "Esa corrida no existe o está fuera de tu alcance." };
  // Task 026 (code review, HIGH): los renglones solo se editan mientras la
  // corrida sigue en revisión. Una `rechazada` o `promovida` ya cerró — sin
  // esto, la bandeja de una corrida descartada seguía aceptando cambios.
  if (corrida.estado !== "en_revision") {
    return { ok: false, mensaje: "Esa corrida ya no está en revisión; sus renglones no se editan." };
  }
  // Task 062 (review): un documento se decide completo en "Corrige o decide";
  // aprobar o descartar un pago suelto se saltaría sus dudas o truncaría el plan.
  if (corrida.modo === "documento") {
    return { ok: false, mensaje: "Los renglones de un documento se corrigen desde su pantalla, no uno por uno." };
  }

  const validacion = validarPropuestaCorregida(destino, datos);
  if (!validacion.ok) return { ok: false, mensaje: validacion.mensaje };

  // 🚨 `canonico.gastos`/`pagos_recibidos`.business_key es NOT NULL, y un
  // renglón "incompleto" —el que precisamente llega aquí a corregirse— puede
  // haber quedado con `business_key = null` desde la extracción: el motivo
  // más común es que la columna identificadora (p. ej. "Solicitud de
  // Recursos") venía vacía en el archivo, y de ahí sale el business_key. Sin
  // esto, promover un renglón corregido así siempre reventaría con una
  // violación NOT NULL — reproducido de verdad contra Postgres antes de
  // escribir este fix. `renglon:<id del renglón>` es estable para ESTE
  // renglón (su id de UUID no cambia), pero no across un reproceso del mismo
  // archivo: si se vuelve a subir, la extracción crea un renglón nuevo con
  // otro id, y por lo tanto otra llave — dos gastos distintos en vez de una
  // versión que reemplaza a la otra. Aceptado y documentado: es un caso raro
  // (falta el identificador de la fila en el propio archivo origen) y ya era
  // un caso sin solución "correcta" posible — no hay ninguna llave natural
  // que sobreviva a un reproceso si el archivo mismo no la trae.
  const [renglonActual] = await seleccionarEn(
    alcance,
    renglonesInIngesta,
    and(eq(renglonesInIngesta.id, renglonId), eq(renglonesInIngesta.corridaId, corridaId)),
  );
  if (!renglonActual) return { ok: false, mensaje: "Ese renglón no existe o está fuera de tu alcance." };
  const businessKey = renglonActual.businessKey ?? `renglon:${renglonId}`;

  try {
    const escritos = await actualizarEn(
      alcance,
      renglonesInIngesta,
      {
        estado: "corregido",
        propuesta: validacion.propuesta,
        businessKey,
        motivoDuda: null,
        revisadoPor: usuario.id,
        revisadoEn: new Date().toISOString(),
      },
      and(
        eq(renglonesInIngesta.id, renglonId),
        eq(renglonesInIngesta.corridaId, corridaId),
        eq(renglonesInIngesta.estado, "propuesto"),
      ),
    );
    if (escritos.length === 0) {
      return { ok: false, mensaje: "Ese renglón ya no está pendiente de revisión." };
    }
  } catch (error) {
    return fallaRevision(`corregirRenglon ${renglonId}`, error);
  }

  revalidatePath(`/proyectos/${proyectoId}/carga/${corridaId}`);
  return { ok: true };
}

/**
 * El mensaje real que dejó `raise exception` en `ingesta.aplicar_corrida()`
 * y sus dos puertas — son mensajes que escribimos nosotros mismos ("Quedan
 * renglones sin revisar…", "Corrida … está en estado … — solo se promueve
 * desde en_revision"), no texto de esquema ni de otro tenant, así que se
 * pueden mostrar tal cual. Mismo mecanismo de `.cause` que ya documentó
 * `esViolacionDeHashDuplicado()` — Drizzle envuelve el `PostgresError` real
 * ahí, no en el objeto de nivel superior.
 */
function mensajeDeErrorSql(error: unknown): string {
  const causa = error instanceof Error ? (error.cause as { message?: string } | undefined) : undefined;
  return causa?.message ?? "No se pudo completar la operación. Vuelve a intentarlo; si sigue, avísanos.";
}

export type ResultadoSimulacionAccion =
  | { ok: true; resultado: ResultadoSimulacion }
  | { ok: false; mensaje: string };

/** El panel de impacto — task 022 Fase D.4. Nunca escribe de verdad: `simular_corrida()` siempre revierte. */
export async function simularPromocion(
  proyectoId: string,
  corridaId: string,
): Promise<ResultadoSimulacionAccion> {
  const { perfil: usuario, alcance } = await requiereSesion();

  const corrida = await corridaEnAlcance(alcance, proyectoId, corridaId);
  if (!corrida) return { ok: false, mensaje: "Esa corrida no existe o está fuera de tu alcance." };
  if (corrida.estado !== "en_revision") {
    return { ok: false, mensaje: "Esa corrida no está lista para promover." };
  }

  try {
    exigirRolQueEscribe(alcance);
    const resultado = await simularCorrida(corridaId, usuario.id);
    return { ok: true, resultado };
  } catch (error) {
    console.error(`[ingesta] simularPromocion ${corridaId}`, error);
    return { ok: false, mensaje: mensajeDeErrorSql(error) };
  }
}

export type ResultadoPromocion =
  | { ok: true; conteos: ConteosPromocion }
  | { ok: false; mensaje: string };

/**
 * Confirma la promoción — task 022 Fase D.5. A diferencia de `simularPromocion()`,
 * esta sí escribe de verdad: `ingesta.promover_corrida()` no tiene bloque que
 * revierta.
 */
export async function promoverCorrida(
  proyectoId: string,
  corridaId: string,
): Promise<ResultadoPromocion> {
  const { perfil: usuario, alcance } = await requiereSesion();

  const corrida = await corridaEnAlcance(alcance, proyectoId, corridaId);
  if (!corrida) return { ok: false, mensaje: "Esa corrida no existe o está fuera de tu alcance." };
  if (corrida.estado !== "en_revision") {
    return { ok: false, mensaje: "Esa corrida no está lista para promover." };
  }

  try {
    exigirRolQueEscribe(alcance);
    const conteos = await promoverCorridaSql(corridaId, usuario.id);

    revalidatePath(`/proyectos/${proyectoId}`);
    revalidatePath(`/proyectos/${proyectoId}/carga`);
    revalidatePath(`/proyectos/${proyectoId}/carga/${corridaId}`);
    revalidatePath(`/proyectos/${proyectoId}/egresos`);
    // Task 062: un documento aplicado cambia el plan de pagos, la ficha de
    // la unidad o los contratos de obra.
    revalidatePath(`/proyectos/${proyectoId}/cobranza`);
    revalidatePath(`/proyectos/${proyectoId}/inventario`);
    revalidatePath(`/proyectos/${proyectoId}/obra`);

    return { ok: true, conteos };
  } catch (error) {
    console.error(`[ingesta] promoverCorrida ${corridaId}`, error);
    return { ok: false, mensaje: mensajeDeErrorSql(error) };
  }
}
