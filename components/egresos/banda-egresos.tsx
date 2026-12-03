import { formatoEntero, formatoMoneda } from "@/lib/formato";

/**
 * La banda de totales de egresos.
 *
 * **Las tres cifras vienen de tres fuentes distintas y ninguna se suma aquí.**
 * El erogado es `v_pyl.egresos_totales` —la misma cifra que el dashboard, para
 * que no puedan diferir—, el conteo de partidas es la longitud de lo que
 * devolvió la vista, y el de movimientos lo cuenta Postgres con `head: true`.
 *
 * La alternativa era sumar los once `erogado` en el componente. Se vería
 * idéntico hoy y divergiría el día que una partida quedara fuera de la vista
 * por cualquier razón, y entonces el dashboard y esta página dirían cifras
 * distintas sin que nadie supiera cuál creer.
 */
export function BandaEgresos({
  erogado,
  partidas,
  movimientos,
}: {
  /** `v_pyl.egresos_totales`. Null = no disponible, nunca cero. */
  erogado: number | null;
  partidas: number;
  movimientos: number;
}) {
  return (
    <div className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div className="grid grid-cols-3 gap-4">
        <div>
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Erogado
          </p>
          <p className="num text-seccion font-semibold">
            {formatoMoneda(erogado)}
          </p>
        </div>

        <div>
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Partidas
          </p>
          <p className="num text-seccion font-semibold">
            {formatoEntero(partidas)}
          </p>
        </div>

        <div>
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Movimientos
          </p>
          <p className="num text-seccion font-semibold">
            {formatoEntero(movimientos)}
          </p>
        </div>
      </div>
    </div>
  );
}
