import { formatoEntero, formatoMoneda } from "@/lib/formato";

/**
 * La banda de totales de Obra.
 *
 * **Ninguna cifra se suma aquí.** `atribuido` sale de la ventana de
 * `v_proveedores`, `contratistas` es la longitud de lo que devolvió la vista, y
 * `contratado` es la suma que hace Postgres sobre `v_contratos_obra`.
 *
 * ---------------------------------------------------------------------------
 * 🚨 «Contratado» y «Pagado» no se restan entre sí en esta banda
 * ---------------------------------------------------------------------------
 * Y la tentación es fuerte, porque parecen un par. **No lo son:** `pagado` es
 * todo lo que salió del proyecto —$254M, todas las partidas— y `contratado` es
 * lo comprometido en los contratos capturados, que hoy son tres y cubren el 87%
 * de una sola partida. Restarlos daría un «saldo por ejercer» que no significa
 * nada.
 *
 * El saldo real vive por contrato, en `v_contratos_obra`, que es donde las dos
 * cifras sí hablan de lo mismo.
 */
export function BandaObra({
  contratistas,
  atribuido,
  contratos,
  contratado,
}: {
  contratistas: number;
  /**
   * Lo pagado a un tercero identificable. Ver el pie de la tabla.
   *
   * **Nulo cuando el proyecto todavía no tiene gastos cargados**, y ahí se pinta
   * «—» y no $0.00: "no se le ha pagado nada a nadie" y "el archivo no ha
   * entrado" son afirmaciones distintas, y solo una de las dos es cierta.
   */
  atribuido: number | null;
  contratos: number;
  /** `sum(contratado)` de `v_contratos_obra`. Null si no hay contratos. */
  contratado: number | null;
}) {
  return (
    <div className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Contratistas
          </p>
          <p className="num text-seccion font-semibold">
            {formatoEntero(contratistas)}
          </p>
        </div>

        <div>
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Pagado a proveedores
          </p>
          <p className="num text-seccion font-semibold">
            {formatoMoneda(atribuido)}
          </p>
        </div>

        <div>
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Contratos
          </p>
          <p className="num text-seccion font-semibold">
            {formatoEntero(contratos)}
          </p>
        </div>

        <div>
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Contratado
          </p>
          {/*
            Guion y no $0.00 cuando no hay contratos capturados. «Se contrató
            cero» sería falso: Ahuehuetes tiene $137.5M de obra ejecutada, así
            que lo que falta es la captura, no el compromiso.
          */}
          <p className="num text-seccion font-semibold">
            {formatoMoneda(contratado)}
          </p>
        </div>
      </div>
    </div>
  );
}
