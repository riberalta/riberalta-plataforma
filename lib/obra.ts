import type { CorteDeAvance, RenglonDeProveedor } from "./queries/obra.ts";

/**
 * Qué renglones tiene la pantalla de Obra y cómo cierra su reconciliación.
 *
 * Vive aparte de los componentes por la misma razón que `lib/egresos.ts` y
 * `lib/inventario.ts`: es lógica pura y **la comparten la pantalla y el route
 * handler del CSV**. Que las dos llamen a estas funciones es lo que hace cierta
 * la promesa de que el archivo trae lo que la pantalla mostró.
 *
 * 🚨 **Se han separado tres veces en este proyecto** —el inventario en el task
 * 005, los egresos en el 007 y la trazabilidad en el 008— y las tres veces el
 * síntoma fue el mismo: filas que la pantalla mostraba y el archivo omitía, sin
 * un solo error. Aquí el riesgo es peor que en aquellas, porque lo que se puede
 * perder es justamente el renglón sin beneficiario: un CSV que suma
 * $230,271,527.67 y se reenvía por correo **sin el pie que lo explica** afirma
 * que ése es el total de egresos del proyecto, y no lo es.
 *
 * Nada de esto calcula cifras financieras. Reparte una lista en dos y compara
 * contra cero.
 */

/**
 * Las tres cifras del pie de reconciliación, **leídas de la vista**, no sumadas
 * aquí.
 *
 * Las tres viajan en cada renglón de `v_proveedores` como funciones de ventana
 * particionadas por proyecto, precisamente para que la aplicación no tenga que
 * sumar 108 renglones ni traer dos agregados en dos consultas —dos instantes—
 * para restarlos. Regla 2 del proyecto.
 */
export type Reconciliacion = {
  /** Lo atribuido a un tercero identificable. */
  atribuido: number;
  /** Lo que no lo tiene: 22 movimientos por $23,804,956.49 en Ahuehuetes. */
  sin_beneficiario: number;
  /** El total de egresos vigentes del proyecto. */
  egresos: number;
  /** Cuántos movimientos componen el bucket sin beneficiario. */
  movimientos_sin_beneficiario: number;
};

/** Lo que la pantalla de Obra necesita, ya repartido. */
export type CatalogoDeObra = {
  /** Los proveedores con tercero identificado, del que más cobró al que menos. */
  proveedores: RenglonDeProveedor[];
  /**
   * El pie. **`null` solo cuando el proyecto no tiene un solo gasto**, que es el
   * único caso en que no hay nada que reconciliar. No se inventa un pie en ceros:
   * sería la aplicación afirmando cifras que la vista no dio.
   */
  reconciliacion: Reconciliacion | null;
};

/**
 * Reparte los renglones de `v_proveedores` en el catálogo y su pie.
 *
 * 🚨 **El renglón con `tercero_id` nulo no se descarta: se convierte en el pie.**
 * Es el bucket de los 22 gastos sin beneficiario, y quitarlo sin más dejaría un
 * catálogo que suma $230.3M **pareciendo completo**. Un descuadre que pasa sin
 * dejar rastro es el que nadie descubre hasta que el cliente lo señala.
 *
 * Y cuando ese bucket no existe —un proyecto donde todos los gastos tienen
 * beneficiario— el pie **sigue existiendo**, con `sin_beneficiario` en cero. Ese
 * cero no lo inventa esta función: lo trae la vista, que hace el `coalesce`
 * precisamente para que aquí no haya que decidirlo.
 */
export function catalogoDeObra(
  renglones: readonly RenglonDeProveedor[],
): CatalogoDeObra {
  if (renglones.length === 0) {
    return { proveedores: [], reconciliacion: null };
  }

  const proveedores = renglones.filter((r) => r.tercero_id !== null);
  const bucket = renglones.find((r) => r.tercero_id === null);

  // Las tres cifras se leen de cualquier renglón: la ventana las repite iguales
  // en todos los del mismo proyecto. Se toma el primero y no el bucket, porque
  // el bucket puede no existir y las cifras tienen que salir igual.
  const cualquiera = renglones[0]!;

  return {
    proveedores,
    reconciliacion: {
      atribuido: cualquiera.atribuido_proyecto,
      sin_beneficiario: cualquiera.sin_beneficiario_proyecto,
      egresos: cualquiera.egresos_proyecto,
      // `0` y no null: si no hay bucket, es que **cero** movimientos carecen de
      // beneficiario. Es un conteo verificado, no un dato ausente.
      movimientos_sin_beneficiario: bucket?.movimientos ?? 0,
    },
  };
}

/**
 * ¿La reconciliación cierra?
 *
 * **No es una cifra nueva, es una comprobación**, y por eso vive aquí y no en la
 * vista. Existe para que la pantalla pueda decirlo en voz alta si algún día deja
 * de cerrar, en vez de pintar tres números que no suman y confiar en que alguien
 * los sume de cabeza.
 *
 * ⚠️ **La tolerancia es un centavo, que es la convención escrita del proyecto**
 * (`task_review_datos.md` §1: *"tolerancia absoluta en centavos,
 * `abs(delta) <= 0.01`"*). La primera versión usaba `0.005`, más estricto —y
 * más estricto aquí no es más seguro—: los tres números llegan como `numeric`
 * convertidos a `number`, y acumular en coma flotante es un problema conocido
 * de este repo (un total documentado sale `213821134.92999986`). Un umbral por
 * debajo de la convención puede pintar la alerta roja sobre un ruido de coma
 * flotante que no es un defecto de la vista.
 *
 * Las tres cifras salen de la misma agregación sobre la misma tabla en la misma
 * consulta, así que un delta mayor a un centavo **no es redondeo**: es que la
 * vista cambió de forma, y hay que enterarse.
 */
export function reconciliacionCierra(r: Reconciliacion): boolean {
  return Math.abs(r.atribuido + r.sin_beneficiario - r.egresos) <= 0.01;
}

/**
 * ¿Este proveedor es de los que hay que mirar dos veces?
 *
 * Un tercero marcado **proveedor y socio a la vez** es donde viven los
 * duplicados que descuadran `lectura.v_capital`: "Jorge Arozarena Meldahl"
 * (proveedor y socio, cobró $30,300,000.00 de Obra) y "Jorge Manuel Arozarena
 * Meldahl" (solo socio) son la misma persona, y como ninguno tiene RFC no hay
 * llave para deduplicarlos automáticamente (§14 del task 020).
 *
 * **Esto no los fusiona ni los esconde** —eso es otro task, porque toca capital,
 * cobranza y gastos a la vez—. Solo los señala, que es todo lo que esta pantalla
 * puede hacer honestamente: es donde por fin se ven.
 */
export function esSocioYProveedor(fila: RenglonDeProveedor): boolean {
  return fila.es_socio === true;
}

/**
 * El corte más reciente de cada concepto de avance físico — la curva-S
 * resumida a "dónde va cada fase hoy".
 *
 * `avanceDeObra()` ya entrega los cortes del más nuevo al más viejo (task
 * 013, 3-sep-2026), así que el primero que aparece por concepto es el
 * vigente — mismo idioma que `ultimaCorridaPorModulo()` de `lib/carga.ts`.
 * No suma ni promedia nada: solo se queda con el renglón más reciente.
 */
export function ultimoAvancePorConcepto(
  cortes: readonly CorteDeAvance[],
): Map<string, CorteDeAvance> {
  const mapa = new Map<string, CorteDeAvance>();
  for (const corte of cortes) {
    if (!mapa.has(corte.concepto)) {
      mapa.set(corte.concepto, corte);
    }
  }
  return mapa;
}
