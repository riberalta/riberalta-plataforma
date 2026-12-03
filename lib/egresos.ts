import type {
  NaturalezaPartida,
  PartidaContraPresupuesto,
  PartidaDeEgreso,
} from "@/lib/queries/lectura";

/**
 * Qué renglones tiene la página de egresos, y cuándo hay baseline.
 *
 * Vive aparte de los componentes por la misma razón que `lib/inventario.ts`: es
 * lógica pura y **la comparten la pantalla y el route handler del CSV**. Que
 * las dos llamen a esta función es lo que hace cierta la promesa de que el
 * archivo trae lo que la pantalla mostró.
 *
 * 🚨 **Existe porque ya falló una vez.** El arreglo que hizo aparecer las
 * partidas presupuestadas sin movimientos se aplicó solo a la tabla; el CSV
 * siguió iterando sobre `v_egresos_por_partida` y **omitía esas partidas por
 * completo** —ni en cero, ni marcadas: ausentes—. Un renglón de presupuesto que
 * falta se lee como "esta partida no existe en el sistema", que es peor que un
 * número equivocado porque es silencioso. Es la segunda vez que la pantalla y
 * su exportación se separan en este proyecto; la primera fue el task 005.
 *
 * Nada de esto calcula. Compone listas y compara contra cero.
 */

/**
 * Un renglón de la tabla de egresos.
 *
 * `naturaleza` y `pct_del_total` admiten null porque las partidas que solo
 * tienen presupuesto vienen de `v_real_vs_presupuesto`, que no trae ninguna de
 * las dos.
 */
export type FilaDePartida = Omit<
  PartidaDeEgreso,
  "naturaleza" | "pct_del_total" | "erogado"
> & {
  naturaleza: NaturalezaPartida | null;
  pct_del_total: number | null;
  /**
   * Null solo cuando `puede_ver_costos` lo anula, que es "no disponible para tu
   * alcance" y **no** un cero. Hoy no ocurre: la compuerta entre roles internos
   * se retiró en la 011.
   */
  erogado: number | null;
};

/**
 * ¿Hay baseline de presupuesto cargado?
 *
 * Se responde **sobre las filas que ya se trajeron**, no con una consulta de
 * conteo aparte, y el motivo es una carrera real que levantó el code review:
 * eran dos peticiones a PostgREST, o sea dos transacciones y dos instantes
 * distintos. Si el baseline se borraba entre una y otra, el conteo decía "sí
 * hay" y las filas llegaban en cero, y la pantalla pintaba once partidas con
 * 100 % de sobregiro — exactamente el escenario falso que el banner existe para
 * evitar.
 *
 * Comparar contra cero no es calcular. Sumar sí lo sería, y no se hace.
 */
export function hayBaseline(
  presupuesto: readonly PartidaContraPresupuesto[],
): boolean {
  return presupuesto.some((p) => (p.presupuestado ?? 0) > 0);
}

/**
 * Los renglones de la tabla: las partidas con gastos, más las que solo tienen
 * presupuesto.
 *
 * `v_egresos_por_partida` únicamente trae partidas **con** gastos, así que una
 * partida presupuestada y sin ejercer no aparecería: dinero apartado, invisible
 * en pantalla y ausente del archivo. `v_real_vs_presupuesto` sí la trae, por
 * ser `full outer join`, y de ahí se recupera.
 *
 * **Aquí el cero sí es información**, al revés que en el resto del producto:
 * "presupuestado $5,000,000 y erogado 0.00" dice o que no ha arrancado o que no
 * se está registrando, y las dos cosas la contadora las quiere ver. Lo que
 * sigue prohibido es el cero *inventado* —"presupuestado 0.00" cuando no hay
 * baseline—, que es lo que evita el banner.
 */
export function filasDeEgresos(
  partidas: readonly PartidaDeEgreso[],
  presupuesto: readonly PartidaContraPresupuesto[],
): FilaDePartida[] {
  if (!hayBaseline(presupuesto)) return [...partidas];

  const soloPresupuestadas: FilaDePartida[] = presupuesto
    .filter((p) => !partidas.some((e) => e.partida_id === p.partida_id))
    .map((p) => ({
      proyecto_id: "",
      partida_id: p.partida_id,
      codigo: "",
      partida: p.partida,
      // `naturaleza` no viaja en `v_real_vs_presupuesto`. Va en null y la fila
      // se pinta en neutro. **No se cae a `"otro"`**: esa naturaleza dispara el
      // tratamiento de "sin partida asignada en el origen", que aquí sería una
      // acusación falsa.
      naturaleza: null,
      movimientos: 0,
      // Se lee de la vista. No se asume cero.
      erogado: p.erogado,
      // 🚨 **null, no 0.** Escribir un `0` aquí sería la aplicación produciendo
      // una cifra, que es justo lo que la regla 2 prohíbe. Y tendría un caso en
      // que además es falso: si el erogado del proyecto entero neteara cero, la
      // vista devuelve null en TODAS las partidas por el `nullif` del divisor, y
      // este renglón sería el único imprimiendo "0.00 %" en una columna de
      // guiones. El guion dice la verdad: la vista no da proporción para esta
      // partida.
      pct_del_total: null,
    }));

  return [...partidas, ...soloPresupuestadas];
}
