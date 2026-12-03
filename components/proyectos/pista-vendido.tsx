import { formatoPorcentaje } from "@/lib/formato";
import { proporcionPct } from "@/lib/graficas/escala";
import { colorDeSerie } from "@/lib/graficas/series";

/**
 * La mini barra de `% vendido` de la tarjeta del portafolio — task 027,
 * Fase 3. Mismo patrón que `components/egresos/barra-porcentaje.tsx`: una
 * pista, el relleno y el número escrito al lado, porque el color nunca es el
 * único portador del dato.
 *
 * No lleva `MarcoGrafica`: es un renglón de una tarjeta, no una figura con
 * título y leyenda.
 *
 * `pct_vendido` ya viene calculado por `v_inventario`. `proporcionPct(pct,
 * 100)` solo lo traduce a ancho y devuelve null cuando no hay dato, así que
 * una tarjeta sin porcentaje queda con la pista vacía y "—" al lado, en vez
 * de un relleno en cero que se leería como "0 % vendido" medido.
 */
export function PistaVendido({ pct }: { pct: number | null }) {
  const ancho = proporcionPct(pct, 100);

  return (
    <div className="flex items-center gap-3">
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        aria-hidden
      >
        {ancho != null && ancho > 0 && (
          <div
            className="h-full rounded-full"
            style={{ width: `${ancho}%`, background: colorDeSerie(1) }}
          />
        )}
      </div>
      <span className="num shrink-0 text-nota text-muted-foreground">
        {formatoPorcentaje(pct)} vendido
      </span>
    </div>
  );
}
