import { numero, paraNombreDeArchivo, texto } from "@/lib/csv";
import {
  filasDeEgresos,
  hayBaseline,
  type FilaDePartida,
} from "@/lib/egresos";
import {
  egresosPorPartida,
  realVsPresupuesto,
  type PartidaContraPresupuesto,
} from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Exportación de las partidas de egresos a CSV.
 *
 * **Route handler y no un `Blob` en el navegador.** El task 007 pedía armarlo
 * en el cliente desde las filas ya renderizadas; se resolvió como el CSV del
 * inventario, y por las mismas razones escritas allá: con
 * `Content-Disposition: attachment` el navegador ve un archivo y no memoria, y
 * al reconsultar en el servidor con la sesión **la frontera de alcance aplica a
 * la descarga igual que a la pantalla** (era RLS hasta el task 019; hoy es
 * `requiereSesion()` + las puertas de `lib/db/alcance.ts`, que es justo por qué
 * esta ruta las usa y no consulta a mano). Un CSV armado en el cliente hereda lo que
 * el cliente ya tenía, que hoy coincide y mañana puede no coincidir.
 *
 * Las columnas de presupuesto **solo aparecen si hay baseline**, igual que en
 * la tabla: un archivo con "presupuestado 0.00" en las once partidas afirmaría
 * un sobregiro del 100 % que no existe, y a diferencia de la pantalla, un CSV
 * se reenvía por correo sin el banner que lo explica.
 *
 * 🚨 **Los renglones los compone `filasDeEgresos`, compartida con la página.**
 * La primera versión de este archivo iteraba sobre `v_egresos_por_partida`
 * directamente, así que **omitía las partidas presupuestadas sin movimientos**
 * que la pantalla sí mostraba: ni en cero ni marcadas, ausentes. Un renglón de
 * presupuesto que falta en el archivo de conciliación se lee como "esta partida
 * no existe", que es peor que un número equivocado porque es silencioso. Es la
 * segunda vez en este proyecto que una exportación se separa de su pantalla; la
 * primera fue el CSV del inventario, en el task 005.
 */

const ENCABEZADOS_BASE = [
  "partida",
  "naturaleza",
  "movimientos",
  "erogado",
  "pct_del_total",
] as const;

const ENCABEZADOS_PRESUPUESTO = [
  "presupuestado",
  "variacion",
  "pct_ejercido",
] as const;

function renglon(
  partida: FilaDePartida,
  comparacion: PartidaContraPresupuesto | undefined,
  conBaseline: boolean,
): string {
  const campos = [
    texto(partida.partida),
    texto(partida.naturaleza),
    numero(partida.movimientos),
    numero(partida.erogado),
    numero(partida.pct_del_total),
  ];

  if (conBaseline) {
    campos.push(
      numero(comparacion?.presupuestado ?? null),
      numero(comparacion?.variacion ?? null),
      numero(comparacion?.pct_ejercido ?? null),
    );
  }

  return campos.join(",");
}

export async function GET(
  _peticion: Request,
  { params }: { params: Promise<{ proyectoId: string }> },
) {
  const { proyectoId } = await params;
  const { alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) {
    return new Response("No encontrado", { status: 404 });
  }

  // Las dos de una vez, y `hayBaseline` se decide sobre las filas traídas: dos
  // peticiones separadas son dos instantes, y el archivo tiene que salir de uno
  // solo.
  const [partidas, presupuesto] = await Promise.all([
    egresosPorPartida(alcance, proyectoId),
    realVsPresupuesto(alcance, proyectoId),
  ]);

  const conBaseline = hayBaseline(presupuesto);
  const filas = filasDeEgresos(partidas, presupuesto);
  const porPartida = new Map(presupuesto.map((p) => [p.partida_id, p]));

  const encabezados = conBaseline
    ? [...ENCABEZADOS_BASE, ...ENCABEZADOS_PRESUPUESTO]
    : [...ENCABEZADOS_BASE];

  const cuerpo = [
    encabezados.join(","),
    ...filas.map((partida) =>
      renglon(partida, porPartida.get(partida.partida_id), conBaseline),
    ),
  ].join("\r\n");

  // BOM al frente: sin él, Excel en Windows lee "Administración" como
  // "AdministraciÃ³n". El archivo va a acabar en el Excel de la contadora.
  const csv = `\ufeff${cuerpo}\r\n`;

  const fecha = new Date().toISOString().slice(0, 10);
  const archivo = `egresos-${paraNombreDeArchivo(proyecto.nombre)}-${fecha}.csv`;

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${archivo}"`,
      // Depende de quién lo pida y trae nombres de proveedores del proyecto:
      // no se guarda en ninguna caché intermedia.
      "Cache-Control": "no-store",
    },
  });
}
