import { todosUuid } from "@/lib/ids";
import { proyectosVisibles, type ProyectoVisible } from "@/lib/queries/tenancy";
import { crearClienteServicio } from "@/lib/supabase/server";
import { requiereSesion } from "@/lib/usuario";

/**
 * La puerta de las imágenes a nivel proyecto (portada, 042; foto del mosaico,
 * 043) — misma lógica que los archivos del expediente (task 017): el bucket
 * `expedientes` es privado y sin políticas, así que primero se comprueba que
 * el proyecto esté en el alcance de la sesión y después se redirige a una URL
 * firmada. 404 uniforme para "no existe", "no lo alcanzas" y "no tiene
 * imagen": un 403 confirmaría que el proyecto existe.
 *
 * Las rutas ya vienen amarradas por los `check` de 042/043 a la carpeta del
 * propio proyecto y a una extensión de imagen, así que se sirven en línea.
 */

/** Diez minutos: la firma solo tiene que durar lo que tarda en cargar la página. */
const VIDA_DE_LA_FIRMA = 600;
/** La mitad: un redirect cacheado nunca apunta a una firma vencida. */
const CACHE_DEL_REDIRECT = 300;

export async function servirImagenDeProyecto(
  proyectoId: string,
  rutaDe: (proyecto: ProyectoVisible) => string | null,
): Promise<Response> {
  const { alcance } = await requiereSesion();

  if (!todosUuid(proyectoId)) {
    return new Response("No encontrado", { status: 404 });
  }

  const proyecto = (await proyectosVisibles(alcance)).find((p) => p.id === proyectoId);
  const ruta = proyecto ? rutaDe(proyecto) : null;
  if (!ruta) {
    return new Response("No encontrado", { status: 404 });
  }

  const supabase = await crearClienteServicio();
  const { data, error } = await supabase.storage
    .from("expedientes")
    .createSignedUrl(ruta, VIDA_DE_LA_FIRMA);

  if (error || !data) {
    return new Response("No se pudo preparar la imagen", { status: 502 });
  }

  return new Response(null, {
    status: 307,
    headers: {
      Location: data.signedUrl,
      "Cache-Control": `private, max-age=${CACHE_DEL_REDIRECT}`,
    },
  });
}
