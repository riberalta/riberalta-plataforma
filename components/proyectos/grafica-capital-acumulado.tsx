import { Area, type PuntoDeArea } from "@/components/graficas/area";
import { formatoMes, formatoMonedaKpi } from "@/lib/formato";
import type { MesAcumulado } from "@/lib/queries/lectura";

/**
 * Wrapper delgado sobre `Area` para el panel "Capital acumulado ·
 * exposición" del resumen del proyecto — task 033 §5 y §7 Fase 2 (el
 * componente `Area` ya existe, sin librería, relleno hasta el eje cero).
 *
 * Usa `acumulado_operativo`, no `acumulado` a secas — task 033 §4.1 y §6
 * decisión 6: el acumulado operativo excluye aportaciones de capital y
 * préstamos, así que mide la exposición real del proyecto (lo que Águilas
 * llama "capital requerido"). Es el mismo campo que agrega
 * `v_resumen_proyecto.capital_requerido`, para que el pico marcado aquí y el
 * KPI de la tarjeta siempre coincidan.
 *
 * `flujo` ya viene ascendente por mes desde `flujoAcumulado()`; este
 * componente no ordena ni suma nada, solo mapea el tipo de la consulta al
 * tipo del componente de gráfica.
 */
export function GraficaCapitalAcumulado({
  flujo,
  className,
}: {
  flujo: readonly MesAcumulado[];
  className?: string;
}) {
  const puntos: PuntoDeArea[] = flujo.map((f) => ({
    etiqueta: formatoMes(f.mes),
    valor: f.acumulado_operativo,
  }));

  return (
    <Area
      titulo="Capital acumulado · exposición"
      puntos={puntos}
      marcarPico
      formato={formatoMonedaKpi}
      className={className}
    />
  );
}
