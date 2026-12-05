import type { Capa, ClaseVisual } from "@/lib/fachada/capas";
import { ESTILO_CLASE, ESTILO_VOLADO } from "./capas";
import { cn } from "@/lib/cn";

/** La muestra de una clase: el mismo rectángulo del alzado, en chico. */
function Muestra({ clase }: { clase: ClaseVisual }) {
  const e = ESTILO_CLASE[clase];
  return (
    <svg width="28" height="16" aria-hidden="true" className="shrink-0">
      <rect x="1" y="1" width="26" height="14" className={cn("stroke-1", e.cuerpo)} fill={e.trama} />
      {e.avance && <rect x="1" y="1" width="16" height="14" className={e.avance} />}
    </svg>
  );
}

/**
 * La leyenda de la capa activa. Cada entrada lleva muestra Y palabras: el color
 * nunca es lo único que dice qué es una unidad.
 */
export function Leyenda({ capa, hayAproximadas = false }: { capa: Capa; hayAproximadas?: boolean }) {
  return (
    <ul aria-label={`Leyenda de ${capa.nombre}`} className="flex flex-wrap gap-x-5 gap-y-2 text-nota text-muted-foreground">
      {capa.leyenda.map((l) => (
        <li key={l.clase} className="inline-flex items-center gap-2">
          <Muestra clase={l.clase} />
          <span>
            <span className="font-medium text-foreground">{l.texto}</span>
            {l.detalle && <span> · {l.detalle}</span>}
          </span>
        </li>
      ))}
      <li className="inline-flex items-center gap-2">
        <svg width="28" height="16" aria-hidden="true" className="shrink-0">
          <rect x="1" y="5" width="26" height="10" className={cn("stroke-1", ESTILO_VOLADO)} />
        </svg>
        <span className="font-medium text-foreground">Terraza o volado</span>
      </li>
      {hayAproximadas && (
        <li className="inline-flex items-center gap-2">
          <svg width="28" height="16" aria-hidden="true" className="shrink-0">
            <rect x="1" y="1" width="26" height="14" className="fill-transparent stroke-muted-foreground stroke-1" />
            <line x1="1" y1="13" x2="27" y2="13" className="stroke-foreground/70 stroke-[2] [stroke-dasharray:1_3]" />
          </svg>
          <span>
            <span className="font-medium text-foreground">Ancho aproximado</span>
            <span> · sin m² registrados</span>
          </span>
        </li>
      )}
    </ul>
  );
}
