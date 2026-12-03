import {
  BarrasMensuales,
  type ColumnaMensual,
} from "@/components/graficas/barras-mensuales";
import { formatoMes, formatoMoneda, formatoMonedaKpi } from "@/lib/formato";
import type { Serie } from "@/lib/graficas/series";
import type { MesDeCobranzaDelProyecto } from "@/lib/queries/lectura";

/**
 * Las dos series de la gráfica, con la serie de color fija por significado.
 *
 * `recibido` es la 5 porque **cobranza es la 5 en `/flujo`**
 * (`components/flujo/conceptos.ts`): el dinero que entra se ve del mismo
 * color en las dos pantallas. `programado` va en la 7, la gris del tema,
 * porque es el plan y no un hecho — la barra de referencia, no la que importa.
 */
const SERIE_PROGRAMADO = { etiqueta: "Programado", serie: 7 as Serie };
const SERIE_RECIBIDO = { etiqueta: "Recibido", serie: 5 as Serie };

/**
 * Programado vs recibido por mes — task 027, Fase 4.
 *
 * ---------------------------------------------------------------------------
 * Pinta lo que la tabla de abajo ya muestra, y nada más
 * ---------------------------------------------------------------------------
 * Recibe **los mismos meses que `TablaMeses`** —ya filtrados por
 * `vistaDeCobranza()`—, así que filtrar un mes deja una sola columna en la
 * gráfica y un solo renglón en la tabla: las dos cuentan la misma historia.
 * `programado` y `recibido` son columnas de `lectura.v_cobranza_mensual`; aquí
 * no se suma, resta ni promedia nada (regla 2). Lo único que hace este
 * componente es voltear el orden: la consulta trae del más reciente al más
 * antiguo para la tabla, y un eje de tiempo se lee de izquierda a derecha.
 *
 * ---------------------------------------------------------------------------
 * Las series cambian con `conPlan`, igual que las columnas de la tabla
 * ---------------------------------------------------------------------------
 * Sin plan de pagos cargado, la vista trae `programado = 0` en todos los
 * meses (`coalesce`, no null). Pintar esa serie sería una fila de barras
 * planas con "Programado" en la leyenda, al lado de un banner que dice "se
 * muestra solo lo recibido" y de una tabla sin columna de programado — tres
 * afirmaciones distintas en una pantalla. Por eso la serie entra y sale con
 * el mismo `conPlan` del proyecto entero que gobierna el banner y la tabla,
 * y no con una pregunta al subconjunto filtrado (el code review del task 006
 * ya encontró esa discrepancia una vez).
 *
 * Con plan, un mes cuya vista traiga `programado = 0` se pinta en cero: la
 * vista ya decidió que ahí un cero es un cero (ver `MesDeCobranzaDelProyecto`).
 */
export function GraficaMeses({
  meses,
  conPlan,
  filtrado,
  className,
}: {
  /** Los mismos que pinta `TablaMeses`: ya filtrados. */
  meses: readonly MesDeCobranzaDelProyecto[];
  /** Del proyecto entero, no de lo filtrado. Ver `TablaMeses`. */
  conPlan: boolean;
  /** Con filtro puesto, la descripción tiene que decir de qué habla. */
  filtrado: boolean;
  className?: string;
}) {
  // Ascendente para el eje de tiempo. `mes` es ISO `YYYY-MM-01`, así que el
  // orden lexicográfico es el cronológico. Copia nueva: no se reordena la
  // lista que la tabla también recibe.
  const ascendentes = [...meses].sort((a, b) => a.mes.localeCompare(b.mes));

  const series = conPlan ? [SERIE_PROGRAMADO, SERIE_RECIBIDO] : [SERIE_RECIBIDO];

  const columnas: ColumnaMensual[] = ascendentes.map((mes) => ({
    etiqueta: formatoMes(mes.mes),
    valores: conPlan ? [mes.programado, mes.recibido] : [mes.recibido],
  }));

  return (
    <BarrasMensuales
      titulo={conPlan ? "Programado vs recibido por mes" : "Recibido por mes"}
      descripcion={
        filtrado
          ? "Solo el mes filtrado. La cifra exacta está en la tabla."
          : "La cifra exacta de cada mes está en la tabla."
      }
      columnas={columnas}
      series={series}
      formatoEje={formatoMonedaKpi}
      formatoValor={formatoMoneda}
      className={className}
    />
  );
}
