/**
 * Las siete series de color del tema, como las ve una gráfica — task 027.
 *
 * Los tokens `--chart-1..7` viven en `app/globals.css` en las dos variantes
 * (claro/oscuro), así que una gráfica que pinte con `var(--color-chart-N)`
 * cambia de tema sin código. `TarjetaKpi` ya usa las mismas siete como
 * acento (`bg-chart-N`); esto es la forma de leerlas desde un `<svg>` o un
 * `style`, donde una clase de Tailwind no llega.
 *
 * `Serie` es el mismo tipo que exporta `components/ui/tarjeta-kpi.tsx`: se
 * reexporta para que una pantalla no tenga que importar de un componente de
 * UI solo por un tipo.
 */
export type Serie = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const SERIES: readonly Serie[] = [1, 2, 3, 4, 5, 6, 7];

/** El color de una serie como valor CSS, para `fill`, `stroke` o `background`. */
export function colorDeSerie(serie: Serie): string {
  return `var(--color-chart-${serie})`;
}

/** La `n`-ésima serie, dando la vuelta si hay más de siete. */
export function serieN(indice: number): Serie {
  return SERIES[((indice % SERIES.length) + SERIES.length) % SERIES.length];
}
