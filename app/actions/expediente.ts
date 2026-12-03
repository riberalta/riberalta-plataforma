"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { actualizarEn, insertarEn } from "@/lib/db/alcance";
import { documentosInIngesta } from "@/lib/db/schema";
import {
  CATEGORIAS,
  nombreSeguro,
  rutaDeStorage,
  validarArchivo,
  type CategoriaMedio,
} from "@/lib/expediente";
import { todosUuid } from "@/lib/ids";
import { archivoDelExpediente } from "@/lib/queries/expediente";
import { unidadDeVenta } from "@/lib/queries/lectura";
import { crearClienteServicio } from "@/lib/supabase/server";
import { leerSubida } from "@/lib/subida-directa";
import { requiereSesion } from "@/lib/usuario";

/**
 * Subir y quitar archivos del expediente de una unidad — task 017.
 *
 * ---------------------------------------------------------------------------
 * Las cuatro comprobaciones, y ninguna sobra
 * ---------------------------------------------------------------------------
 * 1. **Sesión y alcance** — `requiereSesion()`. Sin RLS, esto es la frontera.
 * 2. **La unidad existe y es de este proyecto** — `unidadDeVenta()`, que ya
 *    filtra por las dos cosas y por el alcance. Sin esto, un `unidadVentaId`
 *    inventado colgaría archivos de la nada.
 * 3. **El archivo es aceptable** — `validarArchivo()`, la misma función que
 *    usa el formulario. Un `accept="…"` es una sugerencia que se quita desde el
 *    navegador.
 * 4. **El rol escribe** — lo exige `insertarEn()` por dentro, igual que las
 *    fechas de unidad.
 *
 * ---------------------------------------------------------------------------
 * 🚨 El bucket es privado y no tiene políticas
 * ---------------------------------------------------------------------------
 * Storage se toca con `service_role`, que evita todo. **Eso es correcto aquí y
 * sería un agujero en cualquier otro lado:** quien decide si este usuario puede
 * escribir en esta unidad es el `Alcance`, tres líneas más arriba, y ya se
 * comprobó. Poner además políticas sobre `storage.objects` pondría la frontera
 * en dos lugares — justo lo que el task 019 deshizo.
 *
 * Por eso este archivo **no puede** llamarse desde ninguna otra parte sin
 * repetir las cuatro comprobaciones. No es una utilidad de subida: es la puerta.
 */

const BUCKET = "expedientes";

export type ResultadoExpediente =
  | { ok: true }
  | { ok: false; mensaje: string };

/**
 * Se deriva de `CATEGORIAS` en vez de repetir la lista.
 *
 * Escrita a mano era la tercera vez que este proyecto tenía la misma regla en
 * dos lados —el CSV del inventario en el 005, el de egresos en el 007—, y esta
 * fallaba de la peor manera: al agregar una quinta categoría en
 * `lib/expediente.ts`, la pantalla la ofrecería y la subida la rechazaría con
 * "esa sección del expediente no existe", que suena a bug del usuario.
 */
const CATEGORIAS_VALIDAS = new Set<string>(CATEGORIAS);

/**
 * Lo que se le dice al usuario cuando una escritura lanza.
 *
 * El detalle va al log del servidor y **no al navegador**: los mensajes de
 * `alcance.ts` están escritos para quien programa —"la interfaz no debió ofrecer
 * esta acción; revisa la guarda de la pantalla"— y los de Postgres traen nombres
 * de columna y tipos. Ninguno de los dos le sirve a la contadora, y los dos le
 * dicen de más a quien esté probando.
 */
function fallo(contexto: string, error: unknown): ResultadoExpediente {
  console.error(`[expediente] ${contexto}`, error);
  return {
    ok: false,
    mensaje: "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos.",
  };
}

/**
 * Sube un archivo al expediente de una unidad.
 *
 * ⚠️ **El orden es subir primero y escribir la fila después**, y la alternativa
 * se consideró: insertar primero deja, si la subida falla, una fila que apunta a
 * un objeto inexistente — o sea un archivo que la pantalla ofrece y que da 404
 * al abrirlo. Al revés, un fallo entre los dos pasos deja un objeto huérfano en
 * el bucket: invisible, y cuesta unos centavos de almacenamiento.
 *
 * De los dos residuos, el huérfano es el que no miente. El caso normal se
 * limpia solo —si la inserción falla, se borra el objeto— y solo queda basura si
 * el proceso muere justo en medio.
 */
export async function subirAlExpediente(
  _estadoPrevio: ResultadoExpediente | null,
  datos: FormData,
): Promise<ResultadoExpediente> {
  const { perfil: usuario, alcance } = await requiereSesion();

  const proyectoId = String(datos.get("proyectoId") ?? "");
  const unidadVentaId = String(datos.get("unidadVentaId") ?? "");
  const categoriaCruda = String(datos.get("categoria") ?? "");
  const archivo = datos.get("archivo");

  if (!proyectoId || !unidadVentaId) {
    return { ok: false, mensaje: "Falta la unidad a la que va el archivo." };
  }
  // Antes de tocar la base: un id malformado en `eq(columna_uuid, valor)` no
  // devuelve cero filas, lanza `22P02` — y aquí eso saldría por el error
  // boundary de la unidad diciendo que falló su composición.
  if (!todosUuid(proyectoId, unidadVentaId)) {
    return { ok: false, mensaje: "Esa unidad no existe." };
  }
  if (!CATEGORIAS_VALIDAS.has(categoriaCruda)) {
    return { ok: false, mensaje: "Esa sección del expediente no existe." };
  }
  // Task 060: el archivo puede venir ya subido directo a Storage (campos
  // `subida_*`, ver `lib/subida-directa.ts`) — es el camino normal, porque
  // Vercel corta el cuerpo de una acción en 4.5 MB y los contratos pesan eso.
  const subida = leerSubida(datos);
  if (!subida && !(archivo instanceof File)) {
    return { ok: false, mensaje: "No llegó ningún archivo." };
  }

  const categoria = categoriaCruda as CategoriaMedio;
  const tipo = subida ? subida.tipo : (archivo as File).type;
  const bytes = subida ? subida.bytes : (archivo as File).size;
  const nombreOriginal = subida ? subida.nombre : (archivo as File).name;

  const validacion = validarArchivo(tipo, bytes, categoria);
  if (!validacion.ok) return { ok: false, mensaje: validacion.mensaje };

  // La unidad tiene que existir, ser de este proyecto y estar en el alcance. Lo
  // comprueba una sola llamada porque `unidadDeVenta` ya pide las tres cosas.
  const unidad = await unidadDeVenta(alcance, proyectoId, unidadVentaId);
  if (!unidad) {
    return {
      ok: false,
      mensaje: "Esa unidad no existe o está fuera de los proyectos que alcanzas.",
    };
  }

  // El id se genera aquí para poder armar la ruta antes de tener la fila. La
  // ruta no lleva nada que venga del cliente — ver `rutaDeStorage()`.
  const documentoId = subida ? subida.documentoId : crypto.randomUUID();
  const ruta = rutaDeStorage(proyectoId, unidadVentaId, documentoId, tipo);

  const supabase = await crearClienteServicio();

  if (subida) {
    // La ruta tiene que ser EXACTAMENTE la que este servidor calcula para
    // este proyecto, unidad, id y tipo (el formulario no puede apuntar a un
    // objeto ajeno), y el objeto tiene que existir.
    if (subida.ruta !== ruta) return { ok: false, mensaje: "La subida no corresponde a esta unidad." };
    const { data: existe, error: errorExiste } = await supabase.storage.from(BUCKET).exists(ruta);
    if (errorExiste || !existe) return { ok: false, mensaje: "El archivo no terminó de subir. Vuelve a intentarlo." };
  } else {
    const { error: errorSubida } = await supabase.storage
      .from(BUCKET)
      .upload(ruta, archivo as File, {
        contentType: tipo,
        // Sin sobrescritura: la ruta lleva un uuid nuevo cada vez, así que un
        // choque aquí significaría que algo va muy mal y es mejor saberlo.
        upsert: false,
      });

    if (errorSubida) {
      return { ok: false, mensaje: `No se pudo subir: ${errorSubida.message}` };
    }
  }

  try {
    await insertarEn(alcance, documentosInIngesta, proyectoId, {
      id: documentoId,
      unidadVentaId,
      categoria,
      // `tipo` es la clasificación de INGESTA, distinta de `categoria`. Un
      // archivo del expediente no se parsea, así que solo distingue imagen de
      // documento para quien mire la tabla sin contexto.
      tipo: tipo === "application/pdf" ? "otro" : "imagen",
      nombreArchivo: nombreSeguro(nombreOriginal),
      rutaStorage: ruta,
      bytes,
      subidoPor: usuario.id,
      // 🚨 `hash_sha256` se deja NULO a propósito, y no por pereza.
      //
      // `documentos_hash_uk` es único por organización sobre esa columna. Sirve
      // para la idempotencia de la INGESTA —"el mismo archivo no se procesa dos
      // veces"— y aplicada al expediente sería un defecto: el mismo plano tipo
      // no se podría subir a dos departamentos iguales, ni la misma ficha
      // técnica a dos unidades. Con la columna nula, el índice parcial no
      // aplica.
      //
      // Si algún día hace falta detectar duplicados para avisarle al usuario,
      // el hash va en `metadata` y no en la columna con índice único.
      metadata: { origen: "expediente" },
    });
  } catch (error) {
    // Sin fila, el objeto es basura invisible. Se limpia aquí para que el único
    // huérfano posible sea el de un proceso que muere justo en medio.
    await supabase.storage.from(BUCKET).remove([ruta]);
    return fallo(`insertar el documento ${documentoId}`, error);
  }

  revalidatePath(`/proyectos/${proyectoId}/inventario/${unidadVentaId}`);
  return { ok: true };
}

/**
 * Quita un archivo del expediente.
 *
 * ⚠️ **Aquí el orden es al revés que en la subida: primero la fila, luego el
 * objeto.** Si se borrara el objeto primero y la fila fallara, la pantalla
 * seguiría ofreciendo un archivo que ya no existe. Al revés, lo peor que queda
 * es un huérfano invisible — el mismo residuo aceptable de siempre.
 *
 * La fila no se borra: se le quitan `unidad_venta_id` y `categoria`, con lo que
 * sale del expediente por el `isNotNull` de la consulta. **Se conserva porque
 * `subido_por` y `subido_en` son provenance**, y la regla 3 del proyecto dice
 * que un hecho guarda de dónde salió. Que alguien subió y quitó un contrato es
 * exactamente la clase de cosa que uno quiere poder responder después.
 */
export async function quitarDelExpediente(
  _estadoPrevio: ResultadoExpediente | null,
  datos: FormData,
): Promise<ResultadoExpediente> {
  const { alcance } = await requiereSesion();

  const proyectoId = String(datos.get("proyectoId") ?? "");
  const unidadVentaId = String(datos.get("unidadVentaId") ?? "");
  const documentoId = String(datos.get("documentoId") ?? "");

  if (!proyectoId || !unidadVentaId || !documentoId) {
    return { ok: false, mensaje: "Falta el archivo que se va a quitar." };
  }
  if (!todosUuid(proyectoId, unidadVentaId, documentoId)) {
    return {
      ok: false,
      mensaje: "Ese archivo no existe en el expediente de esta unidad.",
    };
  }

  // Pide las tres cosas: sin esto, el documento de otra unidad del mismo
  // proyecto se podría quitar desde esta pantalla.
  const archivo = await archivoDelExpediente(
    alcance,
    proyectoId,
    unidadVentaId,
    documentoId,
  );

  if (!archivo) {
    return {
      ok: false,
      mensaje: "Ese archivo no existe en el expediente de esta unidad.",
    };
  }

  // `actualizarEn()` **lanza** si el rol no escribe, igual que `insertarEn()`.
  // Sin este try, un `viewer` que llegue al POST sin pasar por la pantalla —una
  // Server Action es un endpoint, y `puedeEditar` es guarda de cliente— recibe
  // el error boundary en vez de un mensaje. Es la misma envoltura que
  // `subirAlExpediente` arriba y que `guardarFechasDeUnidad`; tenerla en dos de
  // tres era el descuido.
  let quitadas: { id: unknown }[];
  try {
    quitadas = await actualizarEn(
      alcance,
      documentosInIngesta,
      { unidadVentaId: null, categoria: null },
      eq(documentosInIngesta.id, documentoId),
    );
  } catch (error) {
    return fallo(`quitar el documento ${documentoId}`, error);
  }

  if (quitadas.length === 0) {
    return { ok: false, mensaje: "No se quitó nada." };
  }

  if (archivo.ruta_storage) {
    const supabase = await crearClienteServicio();
    await supabase.storage.from(BUCKET).remove([archivo.ruta_storage]);
  }

  revalidatePath(`/proyectos/${proyectoId}/inventario/${unidadVentaId}`);
  return { ok: true };
}
