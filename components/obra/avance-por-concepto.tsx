import { BarrasHorizontales, type FilaDeBarras } from "@/components/graficas/barras-horizontales";
import { formatoFecha, formatoPorcentaje } from "@/lib/formato";
import type { CorteDeAvance } from "@/lib/queries/obra";

/**
 * Avance físico por concepto, como barras — task 027, Fase 2.
 *
 * Pinta exactamente lo mismo que `TablaAvance`: el corte más reciente de
 * cada concepto (`ultimoAvancePorConcepto()`), en el mismo orden (mayor
 * avance primero) para que la barra y el renglón de la tabla se lean juntos.
 * **No calcula nada**: `porcentaje` y `fecha_corte` son columnas de
 * `canonico.avance_obra`; el eje es fijo `[0, 100]` porque un avance del
 * 40 % tiene que ocupar el 40 % de la pista, no el 100 % por ser el mayor.
 *
 * La tabla no se sustituye: la gráfica da la forma, la tabla la cifra
 * exacta y la fecha del corte en una columna que se puede copiar.
 */
export function AvancePorConcepto({
  avancePorConcepto,
  className,
}: {
  avancePorConcepto: ReadonlyMap<string, CorteDeAvance>;
  className?: string;
}) {
  const filas: FilaDeBarras[] = [...avancePorConcepto.values()]
    .sort((a, b) => b.porcentaje - a.porcentaje)
    .map((corte) => ({
      etiqueta: corte.concepto,
      nota: `Corte ${formatoFecha(corte.fecha_corte)}`,
      valores: [{ valor: corte.porcentaje, serie: 1 }],
    }));

  return (
    <BarrasHorizontales
      titulo="Avance por concepto"
      descripcion="Último corte registrado de cada concepto."
      filas={filas}
      formato={formatoPorcentaje}
      dominioFijo={[0, 100]}
      className={className}
    />
  );
}
