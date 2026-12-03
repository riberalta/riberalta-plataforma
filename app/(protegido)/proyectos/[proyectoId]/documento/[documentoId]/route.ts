import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { seleccionarDe } from "@/lib/db/alcance";
import { vContratosObraInLectura } from "@/lib/db/schema";
import { esRutaDeProyecto } from "@/lib/documentos";
import { esArchivoServibleEnLinea } from "@/lib/expediente";
import { todosUuid } from "@/lib/ids";
import { organizacionPermiteEditar } from "@/lib/permisos";
import { documentoDeProyecto } from "@/lib/queries/documentos";
import { documentoLibre } from "@/lib/queries/documentos-libres";
import { crearClienteServicio } from "@/lib/supabase/server";
import { requiereSesion } from "@/lib/usuario";

/**
 * Entrega un documento de proyecto (el PDF de una licencia o de un contrato
 * de obra) — task 060. Es la hermana de
 * `inventario/[unidadVentaId]/archivo/[documentoId]/route.ts` (expediente de
 * unidad), con las mismas reglas:
 *
 * - `requiereSesion` + `todosUuid` + consulta por proyecto Y documento, 404
 *   uniforme (nunca 403: para quien no alcanza, el archivo no existe).
 * - Por omisión descarga (firma de 60 s con `download:` = nombre original).
 *   Con `?ver=1`, en línea (firma de 600 s, caché del redirect 300 s) si es
 *   PDF o imagen — el visor del task 059.
 * - El nombre del archivo nunca viaja en la URL: la ruta de Storage son ids.
 *
 * Y una regla propia: **un contrato de obra se entrega solo a quien opera**
 * (owner/admin/editor, `organizacionPermiteEditar`) **y además ve el
 * contrato** (`v_contratos_obra` bajo su alcance). Las licencias las ve todo
 * el que alcanza el proyecto, incluido el inversionista, que entra con rol
 * `viewer` (decisión de Alex, 13-oct-2026).
 */

const VIDA_DE_LA_FIRMA = 60;
const VIDA_DE_LA_FIRMA_EN_LINEA = 600;
const CACHE_DEL_REDIRECT_EN_LINEA = 300;

export async function GET(
  peticion: Request,
  { params }: { params: Promise<{ proyectoId: string; documentoId: string }> },
) {
  const { proyectoId, documentoId } = await params;
  const { alcance } = await requiereSesion();

  if (!todosUuid(proyectoId, documentoId)) {
    return new Response("No encontrado", { status: 404 });
  }

  const deProyecto = await documentoDeProyecto(alcance, proyectoId, documentoId);
  // Task 062: un documento de la carga libre (contrato de venta u obra, term
  // sheet) se abre desde su pantalla de confirmación para revisar la cita.
  // Trae datos de compradores: solo quien opera, mismo criterio que obra.
  const libre = deProyecto ? null : await documentoLibre(alcance, proyectoId, documentoId);
  if (libre && !organizacionPermiteEditar(alcance.rolOrganizacion)) {
    return new Response("No encontrado", { status: 404 });
  }
  const documento = deProyecto ?? (libre && {
    ruta_storage: libre.rutaStorage,
    nombre_archivo: libre.nombreArchivo,
    liga: null,
    liga_id: null,
  });
  if (!documento?.ruta_storage || !esRutaDeProyecto(documento.ruta_storage)) {
    return new Response("No encontrado", { status: 404 });
  }

  if (documento.liga === "contrato_obra") {
    // Solo personal que opera (owner/admin/editor): un `viewer` —el rol con
    // el que entra un inversionista— ve licencias, no contratos de obra
    // (decisión de Alex, 13-oct; code review del 060, H1). Mismo 404.
    if (!organizacionPermiteEditar(alcance.rolOrganizacion)) {
      return new Response("No encontrado", { status: 404 });
    }
    const [contrato] = await seleccionarDe(
      alcance,
      vContratosObraInLectura,
      eq(vContratosObraInLectura.contratoId, documento.liga_id),
    );
    if (!contrato) return new Response("No encontrado", { status: 404 });
  }

  const supabase = await crearClienteServicio();
  const pideVer = new URL(peticion.url).searchParams.get("ver") === "1";

  if (pideVer && esArchivoServibleEnLinea(documento.ruta_storage)) {
    const { data, error } = await supabase.storage
      .from("expedientes")
      .createSignedUrl(documento.ruta_storage, VIDA_DE_LA_FIRMA_EN_LINEA);
    if (error || !data) return new Response("No se pudo preparar el archivo", { status: 502 });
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
    .createSignedUrl(documento.ruta_storage, VIDA_DE_LA_FIRMA, { download: documento.nombre_archivo });
  if (error || !data) return new Response("No se pudo preparar la descarga", { status: 502 });

  redirect(data.signedUrl);
}
