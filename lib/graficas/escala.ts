/**
 * Escalas de presentación — task 027.
 *
 * ---------------------------------------------------------------------------
 * REGLA 2 DE CLAUDE.md, LEÍDA CON CUIDADO
 * ---------------------------------------------------------------------------
 * Ninguna métrica se calcula en TypeScript. Lo que hay aquí NO es una
 * métrica: es traducir un número que la vista ya calculó a píxeles — el
 * ancho de una barra, la altura de un punto, dónde caen las marcas del eje.
 * Es exactamente lo que `components/egresos/barra-porcentaje.tsx` ya hace y
 * documenta ("traducir un número a píxeles, no producirlo"). Lo único que
 * este módulo "computa" sobre los datos es su **mínimo y máximo**, para
 * saber cuánto mide el eje. Nunca suma, promedia ni resta cifras entre sí.
 *
 * Vive en un solo archivo a propósito: dos gráficas que calculen el máximo
 * del eje por su cuenta es el arranque del bug recurrente de este repo.
 *
 * Sin dependencias y sin `server-only`: lo carga `lib/pruebas-graficas.ts`
 * con `node --experimental-strip-types`, y lo pueden usar componentes
 * cliente si algún día hace falta.
 */

export type Dominio = readonly [number, number];

function esFinito(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor);
}

/**
 * El `[mínimo, máximo]` de un conjunto de valores, ignorando `null`,
 * `undefined`, `NaN` e infinitos. `null` si no queda ningún valor finito —
 * y quien pinte decide qué hacer con eso ("sin dato", no un eje inventado).
 *
 * `incluirCero` (default `true`) mete el cero en el dominio: una barra
 * siempre arranca en cero, y una gráfica de dinero que no muestre el cero
 * exagera diferencias. Se apaga para series donde el cero no significa nada
 * (una curva-S siempre va de 0 a 100, pero eso se pasa como `dominioFijo`).
 */
export function dominioDe(
  valores: readonly (number | null | undefined)[],
  { incluirCero = true }: { incluirCero?: boolean } = {},
): Dominio | null {
  const finitos = valores.filter(esFinito);
  if (finitos.length === 0) return null;

  let min = Math.min(...finitos);
  let max = Math.max(...finitos);
  if (incluirCero) {
    min = Math.min(min, 0);
    max = Math.max(max, 0);
  }
  return [min, max];
}

/**
 * Una escala lineal `dominio → rango`, como función.
 *
 * Un dominio degenerado (`min === max`) no divide entre cero: se ensancha
 * a `[min, min + 1]` (o `[0, 1]` si es cero) para que el único valor se
 * pinte en el arranque del rango y no en `NaN`. Un dominio así es un caso
 * real, no un borde: un proyecto con un solo mes de flujo.
 */
export function escalaLineal(
  dominio: Dominio,
  rango: Dominio,
): (valor: number) => number {
  const [d0, d1raw] = dominio;
  const d1 = d1raw === d0 ? d0 + 1 : d1raw;
  const [r0, r1] = rango;
  const pendiente = (r1 - r0) / (d1 - d0);
  return (valor: number) => r0 + (valor - d0) * pendiente;
}

/** Acota `valor` a `[min, max]`. Un ancho negativo o de 140 % no es CSS válido. */
export function acotar(valor: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, valor));
}

/**
 * La proporción `valor / total` como porcentaje acotado a `[0, 100]`, para
 * el ancho de una barra. `null` cuando no se puede decir nada: sin valor,
 * sin total, o total no positivo. **No es una métrica**: el porcentaje que
 * se escribe junto a la barra sale de la vista (`pct_vendido`,
 * `pct_ejercido`); esto solo decide cuántos píxeles ocupa.
 */
export function proporcionPct(
  valor: number | null | undefined,
  total: number | null | undefined,
): number | null {
  if (!esFinito(valor) || !esFinito(total) || total <= 0) return null;
  return acotar((valor / total) * 100, 0, 100);
}

/**
 * Marcas "bonitas" para un eje: entre `cantidad - 1` y `cantidad + 2`
 * valores redondos (1, 2, 5 × 10ⁿ) que cubren el dominio. Siempre incluye
 * el cero si el dominio lo contiene, para que la línea base sea una marca.
 */
export function marcas(dominio: Dominio, cantidad = 4): number[] {
  const [min, maxRaw] = dominio;
  const max = maxRaw === min ? min + 1 : maxRaw;
  const bruto = (max - min) / Math.max(1, cantidad);
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const residuo = bruto / potencia;
  const paso =
    (residuo >= 5 ? 5 : residuo >= 2 ? 2 : 1) * potencia;

  const inicio = Math.ceil(min / paso) * paso;
  const resultado: number[] = [];
  for (let v = inicio; v <= max + paso / 2; v += paso) {
    // `+ 0` convierte un `-0` en `0`, que es lo que se quiere escribir.
    resultado.push(Number(v.toFixed(10)) + 0);
  }
  // El eje tiene que CUBRIR el máximo, no quedarse corto: $810 M con marcas
  // hasta $800 M dejaría la barra más alta saliéndose del eje.
  if (resultado.length === 0 || resultado[resultado.length - 1] < max) {
    const ultimo = resultado[resultado.length - 1] ?? inicio - paso;
    resultado.push(Number((ultimo + paso).toFixed(10)) + 0);
  }
  if (min <= 0 && max >= 0 && !resultado.includes(0)) {
    resultado.push(0);
    resultado.sort((a, b) => a - b);
  }
  return resultado;
}

export type SegmentoDeDona = {
  etiqueta: string;
  valor: number;
  /** `valor / total`, acotada a `[0, 1]`. `0` si `total` no es positivo. */
  fraccion: number;
  /** Grados desde arriba (12 en punto), en sentido horario. */
  anguloInicio: number;
  anguloFin: number;
};

/**
 * Reparte `valores` en arcos de una dona, ordenados de mayor a menor (task
 * 033 §7: "leyenda ordenada de mayor a menor").
 *
 * `total` **lo recibe como parámetro, no lo suma aquí** — mismo criterio que
 * `proporcionPct(valor, total)`: la vista ya entrega el total (`v_resumen_
 * proyecto.costo_total`), y sumar los presupuestos por partida en TypeScript
 * para obtenerlo sería la aritmética que la regla 2 prohíbe. Si algún día no
 * hay total que pasar, quien llama decide "sin dato" — esta función no lo
 * inventa sumando lo que tiene a mano.
 *
 * Un valor negativo cuenta como 0 de arco (un presupuesto no es negativo,
 * pero la función no asume la forma de sus datos). Con `total <= 0` todos
 * los segmentos salen con `fraccion = 0` y ningún arco mide más de 0° — la
 * dona no dibuja nada, pero la lista de segmentos sigue completa para que la
 * leyenda pueda listarlos igual, sin arco que combine con el color.
 */
export function segmentosDeDona(
  valores: readonly { etiqueta: string; valor: number }[],
  total: number,
): SegmentoDeDona[] {
  const ordenados = [...valores].sort((a, b) => b.valor - a.valor);

  let acumulado = 0;
  return ordenados.map(({ etiqueta, valor }) => {
    const fraccion = total > 0 ? acotar(Math.max(0, valor) / total, 0, 1) : 0;
    const anguloInicio = acumulado * 360;
    acumulado += fraccion;
    const anguloFin = acumulado * 360;
    return { etiqueta, valor, fraccion, anguloInicio, anguloFin };
  });
}

/**
 * Qué índices de `total` etiquetas caben en un eje X sin encimarse: a lo
 * más `maximo`, repartidos parejo y siempre incluyendo el primero y el
 * último. Presentación pura.
 */
export function indicesVisibles(total: number, maximo: number): Set<number> {
  const visibles = new Set<number>();
  if (total <= 0) return visibles;
  if (total <= maximo) {
    for (let i = 0; i < total; i++) visibles.add(i);
    return visibles;
  }
  const paso = (total - 1) / Math.max(1, maximo - 1);
  for (let k = 0; k < maximo; k++) visibles.add(Math.round(k * paso));
  visibles.add(total - 1);
  return visibles;
}
