import {
  BarrasHorizontales,
  type FilaDeBarras,
} from "@/components/graficas/barras-horizontales";
import { hayBaseline } from "@/lib/egresos";
import { formatoMoneda, formatoPorcentaje } from "@/lib/formato";
import type { Serie } from "@/lib/graficas/series";
import type { PartidaContraPresupuesto } from "@/lib/queries/lectura";

const SERIE_EROGADO: Serie = 1;
const SERIE_PRESUPUESTADO: Serie = 7;

/** De mayor a menor; los null (sin dato) al final. Solo compara. */
function descendente(a: number | null, b: number | null): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (a === b) return 0;
  return a > b ? -1 : 1;
}

/**
 * Task 045 (a pedido de Alex): con presupuesto, la barra más larga arriba —
 * presupuestado de mayor a menor, empate por erogado. Ordenar por erogado
 * dejaba Obra ($83 M presupuestados, 0.24% ejercido) al fondo. Sin baseline,
 * erogado de mayor a menor, como la pantalla de egresos.
 */
function ordenPara(conBaseline: boolean) {
  return (a: PartidaContraPresupuesto, b: PartidaContraPresupuesto): number =>
    conBaseline
      ? descendente(a.presupuestado, b.presupuestado) || descendente(a.erogado, b.erogado)
      : descendente(a.erogado, b.erogado);
}

/**
 * Real vs presupuesto por partida, en barras pareadas — task 027, Fase 3.
 *
 * Cada número sale de `v_real_vs_presupuesto` sin tocarse: `presupuestado`,
 * `erogado` y `pct_ejercido` (la nota bajo cada partida). No hay totales ni
 * variaciones calculadas aquí; la variación ya vive en la tabla de egresos.
 *
 * ---------------------------------------------------------------------------
 * Sin baseline: una sola barra por partida
 * ---------------------------------------------------------------------------
 * Ahuehuetes no tiene presupuesto cargado y la vista, por ser `full outer
 * join`, le devuelve `presupuestado = 0` en cada partida. Pintar la barra de
 * presupuesto con "$0.00" al lado en once renglones afirmaría que el cliente
 * presupuestó cero, que es el cero *inventado* que el banner de egresos
 * existe para impedir. Por eso la pregunta "¿hay baseline?" se responde con
 * `hayBaseline()` —la misma función de `lib/egresos.ts` que decide si la
 * tabla lleva las columnas de presupuesto— y no con una segunda regla local
 * que un día divergiría. Sin baseline se pinta solo lo erogado, con una
 * leyenda de una serie y la descripción diciendo por qué.
 *
 * Con baseline, una partida presupuestada en cero sí muestra "$0.00" y su
 * pista vacía: ahí el cero es información, igual que en la tabla.
 *
 * El orden lo decide `ordenPara()`: con presupuesto, presupuestado de mayor a
 * menor (task 045); sin él, erogado de mayor a menor, como egresos.
 * Ordenar es comparar, no calcular.
 */
export function GraficaPresupuesto({
  presupuesto,
}: {
  presupuesto: readonly PartidaContraPresupuesto[];
}) {
  const conBaseline = hayBaseline(presupuesto);

  // Copia antes de ordenar: el arreglo que llega es de la página y no se muta.
  const ordenadas = [...presupuesto].sort(ordenPara(conBaseline));

  const filas: FilaDeBarras[] = ordenadas.map((p) => ({
    etiqueta: p.partida,
    valores: conBaseline
      ? [
          { valor: p.presupuestado, serie: SERIE_PRESUPUESTADO },
          { valor: p.erogado, serie: SERIE_EROGADO },
        ]
      : [{ valor: p.erogado, serie: SERIE_EROGADO }],
    // `pct_ejercido` viene null cuando no hay presupuesto que ejercer; sin
    // nota, no "— ejercido".
    nota:
      conBaseline && p.pct_ejercido != null
        ? `${formatoPorcentaje(p.pct_ejercido)} ejercido`
        : undefined,
  }));

  return (
    <BarrasHorizontales
      titulo="Real vs presupuesto por partida"
      descripcion={
        conBaseline
          ? "Lo presupuestado y lo erogado de cada partida, sobre un mismo eje."
          : "Sin presupuesto cargado: se muestra solo lo erogado por partida."
      }
      filas={filas}
      formato={formatoMoneda}
      leyenda={
        conBaseline
          ? [
              { etiqueta: "Presupuestado", serie: SERIE_PRESUPUESTADO },
              { etiqueta: "Erogado", serie: SERIE_EROGADO },
            ]
          : [{ etiqueta: "Erogado", serie: SERIE_EROGADO }]
      }
    />
  );
}
