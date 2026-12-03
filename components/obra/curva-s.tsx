import { Linea, type PuntoDeLinea } from "@/components/graficas/linea";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { formatoFecha, formatoPorcentaje } from "@/lib/formato";
import { serieN } from "@/lib/graficas/series";
import type { CorteDeAvance } from "@/lib/queries/obra";

/** Marcas del eje Y sin decimales: "100 %" en vez de "100.00 %", que no cabe a media columna. */
const porcentajeCorto = (valor: number | null): string =>
  valor == null ? "—" : `${Math.round(valor)} %`;

/**
 * El valor de `avance_obra.nivel` que marca un concepto como "el proyecto
 * entero" y no una fase. Hoy ningún dato lo trae (la siembra de San Jerónimo
 * deja `nivel` en `null` en las seis fases) y la columna no tiene semántica
 * documentada en la migración 004 — es la convención que esta pantalla
 * adopta para cuando un insumo real la traiga, no un valor que exista.
 */
const NIVEL_PROYECTO = "proyecto";

/** Cuántas curvas por fase caben en pantalla sin volverse un mosaico ilegible. */
const MAXIMO_DE_FASES = 6;

type SerieDeCurvaS = {
  concepto: string;
  /** `fecha_corte` ISO del primer corte — para ordenar fases sin pasar por el texto formateado. */
  arranque: string;
  puntos: PuntoDeLinea[];
};

/**
 * Los cortes agrupados por concepto y ordenados por fecha, del más antiguo
 * al más reciente. `avanceDeObra()` los entrega al revés (el más nuevo
 * primero, para `ultimoAvancePorConcepto()`); una curva se lee de
 * izquierda a derecha en el tiempo. Solo agrupa y ordena: no suma, no
 * promedia ni interpola — un hueco entre cortes se queda como hueco.
 */
function seriesPorConcepto(cortes: readonly CorteDeAvance[]): SerieDeCurvaS[] {
  const porConcepto = new Map<string, CorteDeAvance[]>();
  for (const corte of cortes) {
    const lista = porConcepto.get(corte.concepto) ?? [];
    porConcepto.set(corte.concepto, [...lista, corte]);
  }

  return [...porConcepto.entries()].map(([concepto, lista]) => {
    const ordenados = [...lista].sort((a, b) =>
      a.fecha_corte.localeCompare(b.fecha_corte),
    );
    return {
      concepto,
      arranque: ordenados[0]?.fecha_corte ?? "",
      puntos: ordenados.map((corte) => ({
        etiqueta: formatoFecha(corte.fecha_corte),
        valor: corte.porcentaje,
      })),
    };
  });
}

/**
 * Qué serie(s) representan la curva-S del proyecto — la regla, explícita:
 *
 * 1. Si hay cortes con `nivel = 'proyecto'`, esos son la curva-S y nada
 *    más: es el concepto global, medido como tal.
 * 2. Si no (el caso de hoy: `nivel` viene `null` en todo), **no hay forma
 *    honesta de elegir una fase como "el proyecto"** — la que tiene más
 *    cortes es la que arrancó primero, no la más representativa, y
 *    promediar las seis para fabricar una curva global es exactamente la
 *    aritmética que la regla 2 de CLAUDE.md prohíbe hacer en TypeScript.
 *    Se pinta entonces la curva de cada fase, ordenadas por la fecha de su
 *    primer corte (la secuencia de obra: cimentación antes que terminados),
 *    hasta `MAXIMO_DE_FASES`. Si algún día hace falta la global, es una
 *    vista (`lectura.v_curva_s`, §3 del task 027), no un `reduce` aquí.
 */
function seriesDeCurvaS(cortes: readonly CorteDeAvance[]): {
  series: SerieDeCurvaS[];
  esNivelProyecto: boolean;
  fasesOmitidas: number;
} {
  const deProyecto = cortes.filter((c) => c.nivel === NIVEL_PROYECTO);
  if (deProyecto.length > 0) {
    return { series: seriesPorConcepto(deProyecto), esNivelProyecto: true, fasesOmitidas: 0 };
  }

  // Las fechas son ISO (`YYYY-MM-DD`), así que el orden de texto es el cronológico.
  const porFase = seriesPorConcepto(cortes).sort((a, b) =>
    a.arranque.localeCompare(b.arranque),
  );
  return {
    series: porFase.slice(0, MAXIMO_DE_FASES),
    esNivelProyecto: false,
    fasesOmitidas: Math.max(0, porFase.length - MAXIMO_DE_FASES),
  };
}

/**
 * La curva-S del avance físico — task 027, Fase 2 (§3, opción 2: sin vista
 * nueva, porque filtrar y ordenar filas no es aritmética).
 *
 * Cada punto es un renglón de `canonico.avance_obra`: `porcentaje` en Y,
 * `fecha_corte` en X. El eje Y es fijo `[0, 100]` — una curva-S se lee
 * contra el 100 %, no contra "el máximo que llegó". Un concepto sin cortes
 * lo resuelve `Linea` con su propio "sin dato"; si no hay cortes en
 * absoluto, la página no llega a pintar esta sección.
 */
export function CurvaS({ cortes }: { cortes: readonly CorteDeAvance[] }) {
  const { series, esNivelProyecto, fasesOmitidas } = seriesDeCurvaS(cortes);

  if (esNivelProyecto) {
    return (
      <div className="grid gap-4">
        {series.map((s) => (
          <Linea
            key={s.concepto}
            titulo={`Curva-S · ${s.concepto}`}
            descripcion="Avance acumulado del proyecto por fecha de corte."
            puntos={s.puntos}
            serie={1}
            formato={formatoPorcentaje}
            formatoEje={porcentajeCorto}
            dominioFijo={[0, 100]}
          />
        ))}
        <TablaDeCortes cortes={cortes} />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-nota text-muted-foreground">
        No hay un concepto de nivel proyecto registrado, así que la curva-S se
        muestra por fase, en el orden en que arrancó cada una.
        {fasesOmitidas > 0 &&
          ` Se muestran las primeras ${MAXIMO_DE_FASES}; ${fasesOmitidas} más quedan solo en la tabla.`}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {series.map((s, i) => (
          <Linea
            key={s.concepto}
            titulo={`Curva-S · ${s.concepto}`}
            puntos={s.puntos}
            serie={serieN(i)}
            formato={formatoPorcentaje}
            formatoEje={porcentajeCorto}
            dominioFijo={[0, 100]}
            compacta
          />
        ))}
      </div>
      <TablaDeCortes cortes={cortes} />
    </div>
  );
}

/**
 * La serie completa de cortes como texto, plegada — hallazgo MEDIUM del code
 * review del task 027: los puntos intermedios de la curva solo se leían por
 * tooltip, y `TablaAvance` muestra únicamente el último corte por concepto.
 * "El color nunca es el único portador del dato" también vale para una línea.
 */
function TablaDeCortes({ cortes }: { cortes: readonly CorteDeAvance[] }) {
  const ordenados = [...cortes].sort(
    (a, b) => a.concepto.localeCompare(b.concepto) || a.fecha_corte.localeCompare(b.fecha_corte),
  );
  return (
    <details className="rounded-card border bg-card px-4 py-2">
      <summary className="cursor-pointer text-nota text-muted-foreground">
        Ver los {ordenados.length} cortes que dibujan estas curvas
      </summary>
      <div className="mt-2 overflow-x-auto">
        <Tabla>
          <EncabezadoTabla>
            <tr>
              <Th>Concepto</Th>
              <Th>Corte</Th>
              <Th className="text-right">Avance</Th>
            </tr>
          </EncabezadoTabla>
          <CuerpoTabla>
            {ordenados.map((c) => (
              <tr key={`${c.concepto}-${c.fecha_corte}`}>
                <Td>{c.concepto}</Td>
                <Td>{formatoFecha(c.fecha_corte)}</Td>
                <Td className="num text-right">{formatoPorcentaje(c.porcentaje)}</Td>
              </tr>
            ))}
          </CuerpoTabla>
        </Tabla>
      </div>
    </details>
  );
}
