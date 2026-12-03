import Link from "next/link";
import { etiquetaFase, etiquetaTipo } from "@/lib/etiquetas";

/**
 * `v_valor_proyecto` y `v_inventario` agregan sobre `v_unidades`: sin una
 * sola unidad de venta cargada, ninguna de las dos vistas produce fila. Por
 * eso "sin datos para el dashboard" y "sin unidades de venta" son, hoy, el
 * mismo estado a nivel de vista — pero **no son lo mismo para quien lee la
 * pantalla**: un proyecto puede tener gastos reales cargados y seguir
 * cayendo aquí solo porque falta la lista de precios. `hayEgresos` (task 013
 * Fase 5, 2-sep-2026 — el caso real es San Jerónimo: 195 gastos cargados,
 * cero unidades) distingue las dos, para no decirle "sube el Excel de
 * gastos" a un proyecto que ya lo tiene.
 *
 * ⚠️ `hayEgresos` sale de `v_egresos_por_partida`, que lee **solo**
 * `canonico.gastos` — no prueba que haya pagos. El copy de abajo no debe
 * afirmar "pagos cargados" solo porque esto es verdadero: hallazgo real de
 * la revisión adversaria de Codex, 3-sep-2026 (mismo tipo de sobre-promesa
 * que ya se había corregido para "reconciliados").
 *
 * Ocho ceros parecen un proyecto quebrado, no uno vacío: se muestra la
 * leyenda en vez de la fila de KPIs.
 *
 * `fallo` sí es una tercera cosa, y se distingue: que la consulta no
 * respondiera no autoriza a afirmar que el proyecto está vacío.
 */
export function TarjetaProyectoVacia({
  proyecto,
  puedeCargar,
  fallo = false,
  hayEgresos = false,
}: {
  proyecto: { id: string; nombre: string; tipo: string; fase: string };
  puedeCargar: boolean;
  fallo?: boolean;
  hayEgresos?: boolean;
}) {
  return (
    <article className="flex flex-col gap-3 rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div>
        <h3 className="text-titulo font-semibold">{proyecto.nombre}</h3>
        <p className="text-nota text-muted-foreground">
          {etiquetaTipo(proyecto.tipo)} · {etiquetaFase(proyecto.fase)}
        </p>
      </div>

      <p className="text-nota text-muted-foreground">
        {fallo
          ? "No se pudieron consultar las cifras de este proyecto."
          : hayEgresos
            ? "Ya tiene egresos cargados; falta la lista de precios para ver valor, vendido y cobranza."
            : puedeCargar
              ? "Este proyecto todavía no tiene ingesta."
              : "Este proyecto todavía no tiene datos cargados."}
      </p>

      {!fallo && puedeCargar && (
        <Link
          href={`/proyectos/${proyecto.id}/carga`}
          className="inline-flex min-h-9 w-fit items-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
        >
          Ir a la zona de carga
        </Link>
      )}
    </article>
  );
}
