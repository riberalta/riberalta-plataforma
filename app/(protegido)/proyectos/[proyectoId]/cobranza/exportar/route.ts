import { csvDeCobranza, leerFiltros, vistaDeCobranza } from "@/lib/cobranza";
import { paraNombreDeArchivo } from "@/lib/csv";
import { parametrosDe } from "@/lib/inventario";
import { cobranzaMensual, cobranzaPorUnidad } from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Exportación de la cobranza a CSV — task 006.
 *
 * Esta ruta **no sabe filtrar ni sabe escribir CSV**: los filtros salen de
 * `leerFiltros()` y el archivo de `csvDeCobranza()`, las mismas que usa la
 * pantalla. Aquí quedan el guardia, las consultas y las cabeceras.
 *
 * Es el bug recurrente del proyecto —el CSV del inventario en el 005, el de
 * egresos en el 007, y el de trazabilidad que el code review atrapó en el 008— y
 * la defensa es estructural: no hay una segunda implementación que pueda
 * desincronizarse.
 *
 * ⚠️ `parametrosDe()` y no `Object.fromEntries(searchParams.entries())`.
 * Compartir `leerFiltros()` no sirve de nada si se le entregan entradas
 * distintas: ante una clave repetida, aquello se queda con la última y la
 * pantalla con la primera.
 *
 * 🚨 **La reconciliación se calcula sobre TODOS los meses**, igual que en la
 * pantalla, aunque el archivo lleve solo los filtrados. Es una afirmación sobre
 * el proyecto: filtrar un mes no hace que el millón sin aplicar deje de existir,
 * y un archivo que lo omitiera dejaría a quien concilia sin la explicación de
 * por qué la columna `cobrado` suma menos que el recibido.
 */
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

  const [meses, unidades] = await Promise.all([
    cobranzaMensual(alcance, proyectoId),
    cobranzaPorUnidad(alcance, proyectoId),
  ]);

  // La hora va en el encabezado del archivo y no solo la fecha: dos cortes del
  // mismo día sobre datos que se están cargando no son el mismo documento.
  const ahora = new Date();
  const corte = `${ahora.toISOString().slice(0, 10)} ${ahora
    .toISOString()
    .slice(11, 16)} UTC`;

  // El MISMO cableado que la pantalla, y por eso no puede reconciliar distinto.
  const { mesesVisibles, unidadesVisibles, reconciliacion } = vistaDeCobranza(
    meses,
    unidades,
    filtros,
  );

  const csv = csvDeCobranza(
    proyecto.nombre,
    corte,
    filtros,
    mesesVisibles,
    unidadesVisibles,
    reconciliacion,
  );

  const archivo = `cobranza-${paraNombreDeArchivo(proyecto.nombre)}-${ahora
    .toISOString()
    .slice(0, 10)}.csv`;

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${archivo}"`,
      // Trae nombres de compradores y depende de quién lo pida.
      "Cache-Control": "no-store",
    },
  });
}
