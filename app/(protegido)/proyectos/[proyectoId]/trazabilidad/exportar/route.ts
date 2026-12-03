import { parametrosDe } from "@/lib/inventario";
import {
  egresosPorPartida,
  trazabilidadDeGastos,
} from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import {
  csvDeTrazabilidad,
  leerFiltros,
  nombreDelCsv,
} from "@/lib/trazabilidad";
import { requiereSesion } from "@/lib/usuario";

/**
 * Exportación de la trazabilidad a CSV — task 008.
 *
 * ---------------------------------------------------------------------------
 * Esta ruta no sabe filtrar ni sabe escribir CSV, y por eso no puede hacer
 * ninguna de las dos cosas distinto de la pantalla
 * ---------------------------------------------------------------------------
 * Los filtros los lee `leerFiltros()`, el `where` lo pone
 * `condicionesDeTrazabilidad()` dentro de `lib/queries/lectura.ts`, y el archivo
 * lo compone `csvDeTrazabilidad()`. Aquí solo quedan el guardia, la consulta y
 * las cabeceras.
 *
 * No es estética: **la primera versión de este archivo tenía las tres cosas
 * dentro, con sus funciones sin exportar, así que ninguna prueba podía tocarlas**
 * — el code review comprobó que exportar solo la primera página, o ignorar los
 * filtros, pasaba la batería completa. Y el bug recurrente de este proyecto es
 * exactamente ese: el CSV del inventario en el 005 y el de egresos en el 007 se
 * separaron de su pantalla y nadie lo notó hasta conciliar.
 *
 * ⚠️ Los parámetros se traducen con `parametrosDe()` y **no** con
 * `Object.fromEntries(searchParams.entries())`. Compartir `leerFiltros()` no
 * sirve de nada si se le entregan entradas distintas: ante `?partida=A&partida=B`
 * aquello se queda con la última y la pantalla con la primera. Misma URL, dos
 * archivos. También lo levantó el code review.
 */

/**
 * El tope, y **por qué falla en vez de truncar**.
 *
 * Hoy el proyecto más grande tiene 455 movimientos, así que no se alcanza.
 * Existe porque una exportación sin cota crece con los datos del cliente.
 *
 * Lo que **no** hace es cortar en el tope y entregar el archivo: un CSV truncado
 * en silencio es un documento de auditoría al que le faltan renglones sin que
 * nadie lo sepa — el mismo defecto del 007, con otro disfraz.
 */
const TOPE = 20_000;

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

  const url = new URL(peticion.url);
  const filtros = leerFiltros(parametrosDe(url.searchParams));

  // `TOPE + 1` para distinguir "cabe" de "se pasó" sin una consulta de conteo
  // aparte. Las partidas van en paralelo: solo sirven para poner el nombre de la
  // partida filtrada en el nombre del archivo.
  const [movimientos, partidas] = await Promise.all([
    trazabilidadDeGastos(alcance, proyectoId, filtros, 0, TOPE + 1),
    filtros.partidaId
      ? egresosPorPartida(alcance, proyectoId)
      : Promise.resolve([]),
  ]);

  if (movimientos.length > TOPE) {
    return new Response(
      `Son más de ${TOPE.toLocaleString("es-MX")} movimientos. Acota por ` +
        `partida o por fechas y vuelve a exportar.`,
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  const partida = filtros.partidaId
    ? (partidas.find((p) => p.partida_id === filtros.partidaId)?.partida ?? null)
    : null;

  const archivo = nombreDelCsv(
    proyecto.nombre,
    filtros,
    partida,
    new Date().toISOString().slice(0, 10),
  );

  return new Response(csvDeTrazabilidad(movimientos), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${archivo}"`,
      // Depende de quién lo pida y trae nombres de terceros del proyecto: no se
      // guarda en ninguna caché intermedia.
      "Cache-Control": "no-store",
    },
  });
}
