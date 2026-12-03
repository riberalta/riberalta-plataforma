import { formatoPorcentaje } from "@/lib/formato";
import { serieDeNaturaleza } from "@/lib/etiquetas";

/**
 * La proporción de una partida sobre el total, en barra y en número.
 *
 * **El color nunca es el único portador del dato.** La barra da la magnitud de
 * un vistazo, pero el porcentaje va escrito al lado: quien no distingue los
 * colores de las series, o quien imprima esto en blanco y negro, lee lo mismo.
 *
 * El ancho es el único cálculo del componente y es de presentación pura:
 * `pct_del_total` ya viene calculado por la vista desde la 016. Lo que se hace
 * aquí es traducir un número a píxeles, no producirlo.
 */
export function BarraPorcentaje({
  pct,
  naturaleza,
}: {
  pct: number | null;
  /** Null en las partidas que solo tienen presupuesto: barra en neutro. */
  naturaleza: string | null;
}) {
  return (
    <div className="flex items-center justify-end gap-2">
      <div
        className="h-1.5 w-16 overflow-hidden rounded-full bg-muted"
        aria-hidden
      >
        {pct != null && (
          <div
            className="h-full rounded-full"
            style={{
              // Se acota por los dos lados. Arriba porque una partida puede pasar
              // del 100 %; abajo porque `erogado` puede ser negativo si las
              // notas de crédito superan a los cargos, y un ancho negativo es
              // un valor de CSS sin sentido. El número escrito al lado sí
              // conserva el signo: la barra pierde precisión, el dato no.
              width: `${Math.max(0, Math.min(pct, 100))}%`,
              background: naturaleza
                ? serieDeNaturaleza(naturaleza)
                : "var(--color-chart-7)",
            }}
          />
        )}
      </div>
      <span className="num w-14 text-right text-dato">
        {formatoPorcentaje(pct)}
      </span>
    </div>
  );
}
