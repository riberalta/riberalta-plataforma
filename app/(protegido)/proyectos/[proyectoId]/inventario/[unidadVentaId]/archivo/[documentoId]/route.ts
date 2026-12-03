import { redirect } from "next/navigation";
import { todosUuid } from "@/lib/ids";
import { admiteImagenes, esImagenGuardada, esPdfGuardado } from "@/lib/expediente";
import {
  archivoDelExpediente,
  type ArchivoDelExpediente,
} from "@/lib/queries/expediente";
import { crearClienteServicio } from "@/lib/supabase/server";
import { requiereSesion } from "@/lib/usuario";

/**
 * La puerta de los archivos del expediente — task 017, Decisión D.
 *
 * ---------------------------------------------------------------------------
 * Por qué existe esta ruta y no un enlace directo
 * ---------------------------------------------------------------------------
 * El bucket `expedientes` es privado y **no tiene una sola política sobre
 * `storage.objects`**. Eso no es exceso de celo: desde el task 019 la frontera
 * de autorización vive en `lib/db/alcance.ts`, y una política de Storage la
 * pondría en dos lugares otra vez — justo lo que la migración 017 deshizo.
 *
 * Y hay algo peor que la duplicación: un archivo servido por URL directa
 * **nunca pasa por nuestro servidor**, así que no aparece en ninguna de nuestras
 * pruebas de aislamiento. Sería la única puerta del producto que `pruebas:alcance`
 * no puede vigilar.
 *
 * Así que se comprueba primero y se entrega después, exactamente como hacen las
 * dos rutas de exportación a CSV.
 *
 * ---------------------------------------------------------------------------
 * Es un route handler y no una página, y eso es la convención del repo
 * ---------------------------------------------------------------------------
 * `task_template.md` §8: las rutas de API son para respuestas que no son HTML.
 * Una descarga lo es. Las mutaciones van por Server Action —`app/actions/`— y
 * por eso subir y quitar viven allá y esto solo lee.
 *
 * ---------------------------------------------------------------------------
 * Modo en línea (`?ver=1`) — task 042, miniaturas de la galería
 * ---------------------------------------------------------------------------
 * Por omisión la firma lleva `download:` y el navegador **descarga**. Con
 * `?ver=1` se firma sin `download` para que un `<img>` pueda pintarla, y eso
 * se concede solo si las dos cosas dicen "imagen":
 *
 * - la categoría admite imágenes (`render`, `foto` o `plano`), y
 * - la extensión de `ruta_storage` es jpg/png/webp. La ruta la arma
 *   `rutaDeStorage()` con el MIME que la Server Action ya validó contra
 *   `TIPOS_PERMITIDOS`, así que la extensión es el tipo real guardado.
 *
 * **Task 059 (13-oct-2026): un PDF también se sirve en línea** con `?ver=1`,
 * por la extensión `.pdf` de `ruta_storage` (puesta por `rutaDeStorage()` con
 * el MIME validado en la subida). El task 042 lo había dejado fuera por
 * precaución ("en línea, un PDF o un HTML corren en el origen de Storage");
 * se revisó y el riesgo es bajo: la URL firmada apunta al dominio de Supabase
 * Storage, no al de la app, así que lo que traiga el archivo no corre con
 * nuestro origen ni nuestra sesión. Lo que sigue sin servirse en línea es
 * cualquier otra cosa (la lista blanca de la subida solo admite imagen y
 * PDF). Para PDF **no se firma en lote desde la página** (sí para imágenes):
 * cada apertura pasa por aquí, revalida sesión y alcance, y la firma vive
 * 600 s — un contrato trae datos del comprador y no debe quedar una hora en
 * el HTML.
 *
 * El acceso **no cambia**: el `?ver=1` se evalúa después del mismo
 * `requiereSesion` + `todosUuid` + `archivoDelExpediente` y del mismo 404
 * uniforme. Lo único que cambia es la cabecera con la que se firma.
 */

/** Un minuto. La URL de descarga se usa en el instante en que se recibe. */
const VIDA_DE_LA_FIRMA = 60;

/**
 * Diez minutos para el modo en línea. Un `<img loading="lazy">` puede pedir su
 * archivo un rato después de pintarse la página (cuando se hace scroll), y el
 * navegador puede re-pedir la imagen al volver a la pestaña.
 */
const VIDA_DE_LA_FIRMA_EN_LINEA = 600;

/**
 * Cuánto puede el navegador reutilizar el **redirect** en línea. Es la mitad de
 * la firma a propósito: un redirect cacheado en el segundo 299 todavía apunta a
 * una URL con 301 segundos de vida, así que nunca se reutiliza un redirect hacia
 * una firma caducada. `private` porque la respuesta depende de la sesión y no
 * debe quedarse en ningún caché compartido.
 */
const CACHE_DEL_REDIRECT_EN_LINEA = 300;

/** ¿Se puede servir en línea? Categoría que admite imágenes Y objeto que es imagen. */
function esImagenServibleEnLinea(archivo: ArchivoDelExpediente): boolean {
  return admiteImagenes(archivo.categoria) && esImagenGuardada(archivo.ruta_storage);
}

/**
 * Task 059: un PDF también se sirve en línea (`?ver=1`). Storage lo entrega
 * con `Content-Type: application/pdf` e `inline`, y el navegador lo pinta en
 * el `<iframe>` del visor. Con `download:` (la rama de abajo) lo guardaría.
 */
function esServibleEnLinea(archivo: ArchivoDelExpediente): boolean {
  return esImagenServibleEnLinea(archivo) || esPdfGuardado(archivo.ruta_storage);
}

export async function GET(
  peticion: Request,
  { params }: { params: Promise<{ proyectoId: string; unidadVentaId: string; documentoId: string }> },
) {
  const { proyectoId, unidadVentaId, documentoId } = await params;

  // Si no hay sesión, `requiereSesion()` redirige a /login. Es la misma guarda
  // que las páginas, y va primero que nada.
  const { alcance } = await requiereSesion();

  // 🚨 Los tres ids se validan antes de consultar, y el 404 de aquí es el mismo
  // 404 de abajo a propósito.
  //
  // Sin esto, un id malformado no llega a la consulta como "no existe": llega a
  // Postgres, que responde `22P02 invalid input syntax for type uuid`. Un route
  // handler no pasa por `error.tsx`, así que eso sale como **500** — y un 500
  // frente a un 404 le dice a quien prueba ids que la diferencia entre sus dos
  // intentos estuvo en la forma del id, no en lo que alcanza. Es exactamente la
  // pista que el 404 uniforme existe para no dar.
  if (!todosUuid(proyectoId, unidadVentaId, documentoId)) {
    return new Response("No encontrado", { status: 404 });
  }

  // Pide las tres cosas —proyecto, unidad y documento—, no solo el id. Con el id
  // bastaría para encontrar la fila, y entonces
  // /proyectos/A/inventario/<unidad-de-A>/archivo/<documento-de-B> entregaría el
  // archivo de B. El Alcance impide que sea de otra organización; esto impide
  // que sea de otra unidad.
  const archivo = await archivoDelExpediente(
    alcance,
    proyectoId,
    unidadVentaId,
    documentoId,
  );

  // 404 y no 403: para quien no lo alcanza, el archivo no existe. Un 403
  // confirmaría que sí, que es justo lo que no se le quiere decir a alguien que
  // está probando ids.
  if (!archivo?.ruta_storage) {
    return new Response("No encontrado", { status: 404 });
  }

  const supabase = await crearClienteServicio();
  const pideVer = new URL(peticion.url).searchParams.get("ver") === "1";

  if (pideVer && esServibleEnLinea(archivo)) {
    // Sin `download`: Storage la sirve con el Content-Type con que se subió
    // (uno de los tres de imagen) y `inline`, que es lo que necesita `<img>`.
    const { data, error } = await supabase.storage
      .from("expedientes")
      .createSignedUrl(archivo.ruta_storage, VIDA_DE_LA_FIRMA_EN_LINEA);

    if (error || !data) {
      return new Response("No se pudo preparar el archivo", { status: 502 });
    }

    // `redirect()` no deja poner cabeceras, y aquí sí se quiere una: el
    // `Cache-Control` que evita firmar de nuevo cada vez que el navegador
    // vuelve a pedir la misma miniatura.
    return new Response(null, {
      status: 307,
      headers: {
        Location: data.signedUrl,
        "Cache-Control": `private, max-age=${CACHE_DEL_REDIRECT_EN_LINEA}`,
      },
    });
  }

  const { data, error } = await supabase.storage
    .from("expedientes")
    .createSignedUrl(archivo.ruta_storage, VIDA_DE_LA_FIRMA, {
      // El nombre que ve el cliente al descargar es el original, no el uuid de
      // la ruta. La ruta se arma solo con ids del servidor justamente para que
      // el nombre —que puede traer el del comprador— no viaje en la URL.
      download: archivo.nombre_archivo,
    });

  if (error || !data) {
    return new Response("No se pudo preparar la descarga", { status: 502 });
  }

  // 307 y no 302: preserva el método y deja claro que es temporal. La URL
  // firmada caduca en un minuto, así que este redirect no se debe cachear.
  redirect(data.signedUrl);
}
