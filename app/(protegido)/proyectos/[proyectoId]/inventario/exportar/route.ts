import { numero, paraNombreDeArchivo, texto } from "@/lib/csv";
import { aplicarFiltros, leerFiltros, parametrosDe } from "@/lib/inventario";
import { unidadesDelProyecto, type UnidadDeVenta } from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Exportación del inventario a CSV.
 *
 * **Route handler y no Server Action porque es una lectura.** Las Server
 * Actions son POST y existen para mutar; además obligarían a que la descarga
 * pasara por un `Blob` en el cliente, y entonces el navegador no vería un
 * archivo, vería memoria. Aquí se responde `text/csv` con
 * `Content-Disposition: attachment` y la descarga es nativa.
 *
 * **Corre con la sesión del usuario y consulta por las mismas puertas que la
 * pantalla** (`requiereSesion()` → `lib/db/alcance.ts`; era RLS con clave
 * anónima y JWT hasta el task 019): el archivo no puede traer una sola fila
 * fuera del alcance de quien lo descarga.
 * `service_role` aquí entregaría las 30 unidades con nombres de compradores a
 * cualquiera; es la vía de fuga con su propia puerta, y por eso la puerta usa
 * la misma llave que la pantalla.
 *
 * **Los filtros se reaplican en el servidor** con las mismas funciones que usa
 * la página —`leerFiltros` y `aplicarFiltros` de `lib/inventario.ts`—, sobre
 * filas reconsultadas. No se confía en renglones que mande el cliente, y una
 * segunda implementación del filtro sería la forma más natural de que el
 * archivo y la pantalla dejaran de coincidir sin que nadie lo note.
 *
 * ⚠️ Estira una convención y conviene decirlo: `app_pages_and_functionality.md`
 * dice que `app/` solo lleva `page`, `layout`, `loading` y `error`. `exportar/`
 * es su propio segmento con un solo `route.ts`, y **no se mete bajo `app/api/`
 * a propósito**: ahí van webhooks de terceros, no descargas internas.
 */

const ENCABEZADOS = [
  "unidad",
  "estatus",
  "canal",
  "cliente",
  "m2_total",
  "precio_lista",
  "precio_m2",
  "cobrado",
  "por_cobrar",
  "fecha_venta",
  "fecha_escritura",
] as const;

function renglon(unidad: UnidadDeVenta): string {
  return [
    texto(unidad.etiqueta),
    texto(unidad.estatus),
    texto(unidad.canal),
    texto(unidad.cliente),
    numero(unidad.m2_total),
    numero(unidad.precio_lista),
    numero(unidad.precio_m2),
    numero(unidad.cobrado),
    numero(unidad.por_cobrar),
    texto(unidad.fecha_venta),
    texto(unidad.fecha_escritura),
  ].join(",");
}

export async function GET(
  peticion: Request,
  { params }: { params: Promise<{ proyectoId: string }> },
) {
  const { proyectoId } = await params;
  const { alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) {
    return new Response("No encontrado", { status: 404 });
  }

  // `parametrosDe` vive en `lib/inventario.ts` junto al parser: el route
  // handler y la página tienen que traducir la URL igual, no solo filtrarla
  // igual.
  const filtros = leerFiltros(parametrosDe(new URL(peticion.url).searchParams));

  const unidades = await unidadesDelProyecto(alcance, proyectoId);
  const visibles = aplicarFiltros(unidades, filtros);

  const cuerpo = [ENCABEZADOS.join(","), ...visibles.map(renglon)].join("\r\n");

  // BOM al frente: sin él, Excel en Windows abre el archivo en la página de
  // códigos del sistema y "Gálvez" se lee "GÃ¡lvez". El archivo va a acabar en
  // el Excel de la contadora, así que el BOM no es opcional.
  const csv = `\ufeff${cuerpo}\r\n`;

  const fecha = new Date().toISOString().slice(0, 10);
  const archivo = `inventario-${paraNombreDeArchivo(proyecto.nombre)}-${fecha}.csv`;

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${archivo}"`,
      // El archivo trae PII de compradores y depende de quién lo pida: no se
      // guarda en ninguna caché intermedia.
      "Cache-Control": "no-store",
    },
  });
}
