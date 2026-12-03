"use server";

import { exigirRolQueEscribe } from "@/lib/db/alcance";
import { rutaDeStorageDeProyecto, validarDocumentoDeProyecto } from "@/lib/documentos";
import { FORMATOS_LIBRES, rutaDeDocumentoLibre, validarArchivoLibre } from "@/lib/documentos-libres/formatos";
import { CATEGORIAS, rutaDeStorage, validarArchivo, type CategoriaMedio } from "@/lib/expediente";
import { todosUuid } from "@/lib/ids";
import { unidadDeVenta } from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { BUCKET_DOCUMENTOS, type DestinoDeSubida, type PreparacionDeSubida } from "@/lib/subida-directa";
import { crearClienteServicio } from "@/lib/supabase/server";
import { requiereSesion } from "@/lib/usuario";

/**
 * Paso 1 de la subida directa (ver `lib/subida-directa.ts`): el servidor
 * valida y firma; el navegador sube. Aquí NO viaja el archivo, solo su tipo
 * y tamaño, así que esta acción pesa bytes y nunca choca con el límite de
 * Vercel.
 *
 * Lo que se decide aquí y la acción de registro vuelve a comprobar: el
 * `documentoId` y la `ruta` (solo ids del servidor). Una firma de subida vale
 * para esa ruta exacta y caduca sola; quien la tenga puede subir UN objeto a
 * esa ruta, nada más — no lee ni escribe ningún otro.
 */
export async function prepararSubida(
  peticion: DestinoDeSubida & { tipo: string; bytes: number },
): Promise<PreparacionDeSubida> {
  const { alcance } = await requiereSesion();
  exigirRolQueEscribe(alcance);

  if (!todosUuid(peticion.proyectoId)) return { ok: false, mensaje: "Ese proyecto no existe." };
  const proyectos = await proyectosVisibles(alcance);
  if (!proyectos.some((p) => p.id === peticion.proyectoId)) {
    return { ok: false, mensaje: "Ese proyecto no existe o está fuera de los proyectos que alcanzas." };
  }

  const documentoId = crypto.randomUUID();
  let ruta: string;
  let tipoContenido: string | undefined;

  if (peticion.destino === "expediente") {
    if (!todosUuid(peticion.unidadVentaId)) return { ok: false, mensaje: "Esa unidad no existe." };
    if (!(CATEGORIAS as readonly string[]).includes(peticion.categoria)) {
      return { ok: false, mensaje: "Esa sección del expediente no existe." };
    }
    const categoria = peticion.categoria as CategoriaMedio;
    const validacion = validarArchivo(peticion.tipo, peticion.bytes, categoria);
    if (!validacion.ok) return { ok: false, mensaje: validacion.mensaje };
    const unidad = await unidadDeVenta(alcance, peticion.proyectoId, peticion.unidadVentaId);
    if (!unidad) return { ok: false, mensaje: "Esa unidad no existe o está fuera de los proyectos que alcanzas." };
    ruta = rutaDeStorage(peticion.proyectoId, peticion.unidadVentaId, documentoId, peticion.tipo);
  } else if (peticion.destino === "documento_libre") {
    const validacion = validarArchivoLibre(peticion.nombre, peticion.bytes);
    if (!validacion.ok) return { ok: false, mensaje: validacion.mensaje };
    ruta = rutaDeDocumentoLibre(peticion.proyectoId, documentoId, validacion.extension);
    tipoContenido = FORMATOS_LIBRES[validacion.extension].mime;
  } else {
    const validacion = validarDocumentoDeProyecto(peticion.tipo, peticion.bytes);
    if (!validacion.ok) return { ok: false, mensaje: validacion.mensaje };
    ruta = rutaDeStorageDeProyecto(peticion.proyectoId, documentoId, peticion.tipo);
  }

  const supabase = await crearClienteServicio();
  const { data, error } = await supabase.storage.from(BUCKET_DOCUMENTOS).createSignedUploadUrl(ruta);
  if (error || !data) {
    console.error("[subida-directa] no se pudo firmar la subida", error);
    return { ok: false, mensaje: "No se pudo preparar la subida. Vuelve a intentarlo." };
  }
  return { ok: true, documentoId, ruta, token: data.token, tipoContenido };
}
