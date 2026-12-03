import { TarjetaKpi } from "@/components/ui/tarjeta-kpi";
import { formatoMoneda, formatoMultiplo, formatoPorcentaje } from "@/lib/formato";
import type { Proforma } from "@/lib/queries/proforma";

/**
 * TIR, TIR objetivo, MOIC y los dos precios por m² — del archivo original,
 * SIN repropagar contra el costo de obra ajustado (task 023 §1.3: dependen
 * de la curva de dispersión mensual de `Inputs Proforma!T50`, que A.2 no
 * reimplementa). No tienen un "equivalente vivo": ninguna vista de
 * `lectura` calcula una TIR o un MOIC, así que aquí no hay comparación,
 * solo el contexto del modelo.
 */

/** `tir_proyecto`/`tir_objetivo` llegan como fracción (0.287), igual que
 * `proforma.margen_pct` — ver la nota de `comparacionDelProyecto()`. */
function comoPorcentaje(fraccion: number | null): number | null {
  return fraccion == null ? null : fraccion * 100;
}

export function KpisInformativosProforma({ proforma }: { proforma: Proforma }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      <TarjetaKpi
        etiqueta="TIR del Proyecto"
        valor={formatoPorcentaje(comoPorcentaje(proforma.tir_proyecto))}
        contexto="del modelo original, sin ajustar"
      />
      <TarjetaKpi
        etiqueta="TIR Objetivo"
        valor={formatoPorcentaje(comoPorcentaje(proforma.tir_objetivo))}
        contexto="del modelo original, sin ajustar"
      />
      <TarjetaKpi
        etiqueta="MOIC"
        valor={formatoMultiplo(proforma.moic)}
        contexto="del modelo original, sin ajustar"
      />
      <TarjetaKpi
        etiqueta="Costo de Obra por m²"
        valor={formatoMoneda(proforma.costo_obra_m2)}
        contexto="ver nota de metodología"
      />
      <TarjetaKpi
        etiqueta="Precio Promedio por m²"
        valor={formatoMoneda(proforma.precio_m2_promedio)}
        contexto="del modelo original"
      />
    </div>
  );
}
