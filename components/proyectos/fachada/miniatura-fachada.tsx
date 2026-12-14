import Link from "next/link";
import { cn } from "@/lib/cn";
import { estiloDeUnidad, type UnidadPintable } from "@/lib/fachada/capas";
import type { GeometriaFachada } from "@/lib/fachada/geometria";
import { anchosPorM2, distribuirPorCuerpoYNivel, type UnidadUbicable } from "@/lib/fachada/vista";
import { ESTILO_CLASE } from "./capas";
import { PatronesFachada } from "./patrones";

/** Medidas del dibujo, en unidades del viewBox. */
const ANCHO_CUERPO = 100;
const ALTO_CELDA = 5;
const PASO = 6.5;
const SEPARACION = 10;

/**
 * Miniatura del alzado — task 066, Fase 7. Un dibujo chico y ESTÁTICO de la
 * fachada (colores por estatus, sin texto ni interacción) que lleva a la
 * pantalla completa. Reutiliza `distribuirPorCuerpoYNivel` y `anchosPorM2` de
 * `lib/fachada/vista.ts` y `estiloDeUnidad` de `lib/fachada/capas.ts`: no
 * duplica lógica ni calcula nada. Es un componente de servidor.
 *
 * El SVG va `aria-hidden`: lo que lee un lector de pantalla es el enlace.
 */
export function MiniaturaFachada<T extends UnidadUbicable & UnidadPintable>({
  proyectoId,
  geometria,
  unidades,
  className,
}: {
  proyectoId: string;
  geometria: GeometriaFachada;
  unidades: readonly T[];
  className?: string;
}) {
  const { cuerpos } = anchosPorM2(distribuirPorCuerpoYNivel(geometria, unidades), ANCHO_CUERPO);
  const conUnidades = cuerpos.filter((c) => c.filas.some((f) => f.celdas.length > 0));
  if (conUnidades.length === 0) return null;

  const filasMax = Math.max(...conUnidades.map((c) => c.filas.length));
  const alto = filasMax * PASO;
  const origenes = conUnidades.map((_, i) =>
    conUnidades.slice(0, i).reduce((suma, c) => suma + c.ancho + SEPARACION, 0),
  );
  const dibujados = conUnidades.map((c, i) => ({ c, origen: origenes[i]!, y0: alto - c.filas.length * PASO }));
  const ancho = Math.max(1, origenes[origenes.length - 1]! + conUnidades[conUnidades.length - 1]!.ancho);

  return (
    <section aria-label="Fachada" className={cn("rounded-card border bg-card p-4 shadow-[var(--shadow)]", className)}>
      <PatronesFachada />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-micro font-semibold uppercase tracking-[.08em] text-primary">Fachada</h2>
        <Link
          href={`/proyectos/${proyectoId}/fachada`}
          className="text-nota font-medium text-primary hover:underline"
        >
          Ver la fachada →
        </Link>
      </div>
      <Link href={`/proyectos/${proyectoId}/fachada`} tabIndex={-1} aria-hidden className="mt-3 block">
        <svg viewBox={`0 0 ${ancho} ${alto}`} aria-hidden="true" focusable="false" className="mx-auto block h-auto max-h-48 w-full">
          {dibujados.map(({ c, origen, y0 }) =>
            c.filas.map((f, i) =>
              f.celdas.map((celda) => {
                const est = ESTILO_CLASE[estiloDeUnidad("estatus", celda.unidad).clase];
                const y = y0 + i * PASO;
                return (
                  <g key={`${c.cuerpo.id}-${celda.clave}`}>
                    {celda.vw > 0.5 && (
                      <rect x={origen + celda.vx} y={y + ALTO_CELDA * 0.4} width={celda.vw} height={ALTO_CELDA * 0.6} className="fill-muted-foreground/15" />
                    )}
                    <rect
                      x={origen + celda.x + 0.3}
                      y={y}
                      width={Math.max(0.5, celda.w - 0.6)}
                      height={ALTO_CELDA}
                      fill={est.trama}
                      className={cn("stroke-[0.6]", est.cuerpo)}
                    />
                  </g>
                );
              }),
            ),
          )}
        </svg>
      </Link>
      <p className="mt-2 text-nota text-muted-foreground">Color por estatus; la leyenda y el detalle están en la fachada.</p>
    </section>
  );
}
