import { TarjetaKpi, type Acento } from "@/components/ui/tarjeta-kpi";
import {
  IconoAlerta,
  IconoCapas,
  IconoCartera,
  IconoMonedas,
  IconoObjetivo,
  IconoPorcentaje,
  IconoRegla,
  IconoTendenciaAlza,
} from "@/components/ui/icono";
import {
  formatoEntero,
  formatoMes,
  formatoMoneda,
  formatoMonedaKpi,
  formatoPorcentaje,
  GUION,
} from "@/lib/formato";
import type { InventarioProyecto, PylProyecto, ResumenProyecto } from "@/lib/queries/lectura";
import type { Proforma } from "@/lib/queries/proforma";

/**
 * Los umbrales del semáforo de margen/riesgo de obra son opinión de Águilas,
 * no un dato de la base — se copian como constantes con su origen anotado
 * (task 033 §10). Clasificar con `>=`/`<` es comparar, no calcular: la regla
 * 2 de CLAUDE.md lo permite.
 */
const UMBRAL_MARGEN_HOLGADO = 25; // Águilas: >=25% "Holgado"
const UMBRAL_MARGEN_AJUSTADO = 12; // Águilas: >=12% "Ajustado", si no "Riesgo"

/**
 * El set de 8 KPIs aprobado por Alex (task 033 §6.1), estilo
 * "Rancho Las Águilas": cada uno con acento de color, ícono y un sub-texto
 * que explica el número en vez de repetirlo. Reemplaza al set de hoy
 * (ingresos totales, vendido, por vender, cobrado, por cobrar, egresos,
 * utilidad, margen) — ingresos totales y egresos totales no desaparecen del
 * resumen: viven ahora como la meta del panel de ventas y el "costo total"
 * del panel de punto de equilibrio (fuera de este componente).
 *
 * Componente puro de presentación (Fase 3, agente A): cada prop ya viene
 * calculada por una vista de `lectura` (regla 1/2 de CLAUDE.md). Lo único
 * que pasa aquí es comparar (`>=`, `??`, `== null`), ordenar y formatear —
 * nunca sumar, restar, dividir ni promediar.
 */
export function GridKpis({
  resumen,
  pyl,
  inventario,
  proforma,
}: {
  resumen: ResumenProyecto;
  pyl: PylProyecto;
  inventario: InventarioProyecto;
  proforma: Proforma | null;
}) {
  const sinPermiso = pyl.egresos_totales == null;
  const sinGastos = !sinPermiso && pyl.egresos_totales === 0;
  const costoOculto = sinPermiso || sinGastos;

  // `tir_proyecto` llega como fracción (0.287), igual que en
  // `KpisInformativosProforma` (components/proforma/kpis-informativos-proforma.tsx).
  // Convertir a puntos porcentuales antes de formatear es presentación, no la
  // aritmética que prohíbe la regla 2 — mismo criterio que dividir entre un
  // millón dentro de `formatoMonedaKpi`.
  const tirPct =
    proforma?.tir_proyecto != null ? proforma.tir_proyecto * 100 : null;

  const margenObra = resumen.margen_sobre_obra_pct;
  let acentoMargenObra: Acento | undefined;
  let clasificacionMargenObra: string | undefined;
  if (margenObra != null) {
    if (margenObra >= UMBRAL_MARGEN_HOLGADO) {
      acentoMargenObra = "success";
      clasificacionMargenObra = "Holgado";
    } else if (margenObra >= UMBRAL_MARGEN_AJUSTADO) {
      acentoMargenObra = "warning";
      clasificacionMargenObra = "Ajustado";
    } else {
      acentoMargenObra = "destructive";
      clasificacionMargenObra = "Riesgo";
    }
  }
  // Migración 041: con presupuesto, la utilidad y el riesgo de obra son los
  // proyectados (valor − presupuesto); sin él, los de siempre (a la fecha).
  const proyectada = resumen.hay_baseline;
  const contextoMargenObra =
    margenObra != null
      ? `${proyectada ? "util. proyectada ÷ presupuesto obra" : "util ÷ obra"} · ${clasificacionMargenObra}`
      : costoOculto
        ? "no disponible para tu rol"
        : "sin datos de obra";

  return (
    // Único breakpoint 640 px (`sm`), como fija la NFR del task: arriba, dos
    // filas de cuatro; abajo, dos columnas.
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <TarjetaKpi
        etiqueta="Precio/m² ponderado"
        valor={formatoMoneda(inventario.precio_m2_ponderado)}
        contexto="sobre m² totales"
        icono={<IconoRegla />}
        acento={1}
      />

      <TarjetaKpi
        etiqueta="Ingreso firme"
        valor={formatoMonedaKpi(resumen.ingreso_firme)}
        exacto={formatoMoneda(resumen.ingreso_firme)}
        contexto={`${formatoEntero(inventario.vendidas)} vendidas · pipeline ${formatoMonedaKpi(resumen.ingreso_apartado)}`}
        icono={<IconoTendenciaAlza />}
        acento={5}
      />

      <TarjetaKpi
        etiqueta="Disponibilidad"
        valor={formatoEntero(inventario.disponibles)}
        contexto={`${formatoEntero(inventario.vendidas)} vend · ${formatoEntero(inventario.apartadas)} apart · de ${formatoEntero(inventario.unidades_venta)}`}
        icono={<IconoCapas />}
        acento={4}
      />

      <TarjetaKpi
        etiqueta="Cobrado"
        valor={formatoMonedaKpi(pyl.cobrado)}
        exacto={formatoMoneda(pyl.cobrado)}
        contexto={
          resumen.pct_cobrado == null
            ? GUION
            : `${formatoPorcentaje(resumen.pct_cobrado)} de lo vendido`
        }
        icono={<IconoCartera />}
        acento="success"
      />

      <TarjetaKpi
        etiqueta="TIR"
        valor={formatoPorcentaje(tirPct)}
        contexto={proforma ? "proforma" : "sin proforma cargada"}
        icono={<IconoPorcentaje />}
        acento={1}
      />

      <TarjetaKpi
        etiqueta={proyectada ? "Utilidad proyectada" : "Utilidad neta"}
        valor={formatoMonedaKpi(
          sinPermiso ? null : proyectada ? resumen.utilidad_proyectada : sinGastos ? null : pyl.utilidad_neta,
        )}
        exacto={
          sinPermiso
            ? undefined
            : proyectada
              ? formatoMoneda(resumen.utilidad_proyectada)
              : sinGastos
                ? undefined
                : formatoMoneda(pyl.utilidad_neta)
        }
        contexto={
          sinPermiso
            ? "no disponible para tu rol"
            : proyectada
              ? `vs. presupuesto · margen ${formatoPorcentaje(resumen.margen_proyectado_pct)}`
              : sinGastos
                ? "sin gastos cargados"
                : `margen ${formatoPorcentaje(pyl.margen_pct)}`
        }
        icono={<IconoObjetivo />}
        acento={3}
      />

      <TarjetaKpi
        etiqueta="Capital requerido"
        valor={formatoMonedaKpi(resumen.capital_requerido)}
        exacto={
          resumen.capital_requerido == null
            ? undefined
            : formatoMoneda(resumen.capital_requerido)
        }
        contexto={
          resumen.capital_requerido == null
            ? "sin flujo que medir"
            : `pico ${formatoMes(resumen.mes_pico)}`
        }
        icono={<IconoMonedas />}
        acento={2}
      />

      <TarjetaKpi
        etiqueta="Margen / Riesgo obra"
        valor={formatoPorcentaje(margenObra)}
        contexto={contextoMargenObra}
        icono={<IconoAlerta />}
        acento={acentoMargenObra}
      />
    </div>
  );
}
