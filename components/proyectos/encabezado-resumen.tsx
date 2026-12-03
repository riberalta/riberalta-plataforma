import { etiquetaFase, etiquetaTipo } from "@/lib/etiquetas";
import { formatoEntero, formatoFechaHora, formatoMes } from "@/lib/formato";
import type { InventarioProyecto } from "@/lib/queries/lectura";

/**
 * El encabezado estilo "Rancho Las Águilas" del resumen de proyecto
 * (task 033 §5, primer bloque del wireframe): nombre del proyecto grande en
 * serif, una línea de contexto (tipo · fase · ubicación · unidades) y, a la
 * derecha, dos fechas que NO son la misma cosa (revisión pre-entrega, task
 * 034, 7-sep-2026): "Datos al {mes}" es el último mes financiero con
 * movimiento (`v_flujo_mensual_acumulado.mes`, la fecha del hecho) y
 * "cargado el {fecha y hora}" es `promovida_en` de la corrida más reciente
 * (cuándo lo supo el sistema). Antes se mostraba solo la segunda, etiquetada
 * "Actualizado", y se leía como si fuera la primera.
 *
 * Componente puro de presentación (Fase 3, agente A): recibe todo ya
 * resuelto por el llamador — sin fetching, sin cálculo, cero aritmética
 * (regla 2 de CLAUDE.md). El único trabajo aquí es ordenar, formatear y
 * decidir qué segmentos de la línea de contexto mostrar.
 */
export function EncabezadoResumen({
  proyecto,
  inventario,
  ultimaPromocion,
  ultimoMesConMovimiento,
}: {
  proyecto: {
    id: string;
    nombre: string;
    tipo: string;
    fase: string;
    ubicacion: string | null;
  };
  inventario: InventarioProyecto | null;
  /** Instante ISO (`timestamptz`) de la corrida promovida más reciente, o `null` si ninguna. */
  ultimaPromocion: string | null;
  /** `YYYY-MM-01` del último mes con movimiento en `v_flujo_mensual_acumulado`, o `null`. */
  ultimoMesConMovimiento: string | null;
}) {
  // Nunca se inventa "0 unidades": sin inventario, ese segmento se omite —
  // no se pinta un cero que no salió de ninguna vista.
  const segmentos = [etiquetaTipo(proyecto.tipo), etiquetaFase(proyecto.fase)];
  if (proyecto.ubicacion) segmentos.push(proyecto.ubicacion);
  if (inventario) {
    segmentos.push(
      `${formatoEntero(inventario.unidades_venta)} unidades en inventario`,
    );
  }

  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
      <div>
        <p className="text-micro font-medium uppercase tracking-[.28em] text-primary">
          Resumen del proyecto
        </p>
        <h1 className="mt-2 font-display text-[2.3rem] font-medium leading-none sm:text-[2.7rem]">
          {proyecto.nombre}
        </h1>
        <p className="mt-2 text-nota text-muted-foreground">
          {segmentos.join(" · ")}
        </p>
      </div>

      <p className="shrink-0 text-nota text-muted-foreground sm:text-right">
        {ultimoMesConMovimiento && (
          <span className="mb-1 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-foreground">
            <span aria-hidden className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-1.5 rounded-full bg-success" />
            </span>
            Datos al {formatoMes(ultimoMesConMovimiento)}
          </span>
        )}
        <span className="block">
          {ultimaPromocion
            ? `Cargado el ${formatoFechaHora(ultimaPromocion)}`
            : "Sin corridas promovidas todavía"}
        </span>
      </p>
    </header>
  );
}
