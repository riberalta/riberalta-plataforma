/**
 * Dinero al centavo para la pantalla de confirmación — task 062. El resto del
 * producto muestra cifras sin decimales (decisión de Alex, `lib/formato.ts`);
 * aquí no: lo que se confirma es lo que entra a la base, y un descuadre de
 * $0.50 tiene que verse. Solo formatea un decimal que ya viene exacto.
 */
const PESOS = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function dineroExacto(valor: string | null | undefined): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  const n = Number(valor);
  return Number.isFinite(n) ? PESOS.format(n) : valor;
}
