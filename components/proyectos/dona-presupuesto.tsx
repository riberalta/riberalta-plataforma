import { Dona } from "@/components/graficas/dona";
import { formatoMoneda, formatoMonedaKpi } from "@/lib/formato";
import type { PartidaContraPresupuesto, ResumenProyecto } from "@/lib/queries/lectura";

/**
 * "Presupuesto por partida" en dona — task 033 §1 fila 22, §5. Wrapper
 * delgado sobre `Dona` (ya construida en la Fase 2): arma `valores` a partir
 * de `v_real_vs_presupuesto` y pasa `total` ya resuelto por la vista.
 *
 * Filtrar las partidas sin presupuesto positivo es decidir qué tiene algo
 * que mostrar, no calcular. `total` es `null` cuando no hay baseline
 * (`resumen.hay_baseline`), y es `Dona` quien decide pintar su propio
 * "sin dato" — no se duplica esa lógica aquí.
 */
export function DonaPresupuesto({
  presupuesto,
  resumen,
}: {
  presupuesto: readonly PartidaContraPresupuesto[];
  resumen: ResumenProyecto;
}) {
  const valores = presupuesto
    .filter((p) => p.presupuestado != null && p.presupuestado > 0)
    .map((p) => ({ etiqueta: p.partida, valor: p.presupuestado as number }));

  return (
    <Dona
      titulo="Presupuesto por partida"
      valores={valores}
      total={resumen.hay_baseline ? resumen.costo_total : null}
      formatoValor={formatoMoneda}
      formatoTotal={formatoMonedaKpi}
    />
  );
}
