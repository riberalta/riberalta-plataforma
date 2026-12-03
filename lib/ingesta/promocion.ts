import "server-only";

import { sql } from "drizzle-orm";
import { db } from "../db/index.ts";
import { restarDecimales } from "./dinero.ts";
import { numerosComoTexto } from "./json-decimales.ts";

/**
 * Envoltura de `ingesta.simular_corrida`/`promover_corrida` — task 022 Fase D.
 *
 * Ver el eslint.config.mjs para por qué este módulo tiene permiso de cliente
 * crudo, y el encabezado de `Desarrollo/plataforma/db/026_promocion_y_
 * simulacion.sql` para por qué las dos funciones reciben `usuarioId` como
 * parámetro en vez de derivarlo de `auth.uid()` (que es siempre `null` bajo
 * esta conexión). **Ninguna de las dos funciones de aquí verifica alcance —
 * eso ya lo hizo el llamador** (`app/actions/ingesta.ts`, con
 * `corridaPorId()` antes de llegar aquí). No llamar a este módulo con un
 * `corridaId` que no se haya verificado así.
 */

/** Una fila de `lectura.v_pyl` tal como la devuelve `to_jsonb()` — snake_case, como en la vista. */
export type FilaPyl = {
  proyecto_id: string;
  ingresos_totales: string;
  vendido: string | null;
  por_vender: string | null;
  cobrado: string | null;
  por_cobrar: string | null;
  egresos_totales: string | null;
  utilidad_neta: string | null;
  margen_pct: string | null;
};

export type ConteosPromocion = {
  gastos: number;
  pagos_recibidos: number;
  /** Task 062 (migración 047): destinos de la carga libre de documentos. */
  plan_pagos?: number;
  unidades_venta?: number;
  contratos_obra?: number;
};

/** Task 062: lo que la simulación midió por destino — montos como texto exacto, sumados en SQL. */
export type PlanNuevo = {
  unidad: string;
  pagos: string;
  total: string;
  primera: string;
  ultima: string;
  precio_lista: string | null;
  cuadra: boolean;
  cliente: string | null;
};
/** `de_hoja`: el plan que se cierra vino de una hoja de cobranza (calendario real), no de un contrato. */
export type PlanCerrado = { unidad: string; pagos: string; total: string; de_hoja?: boolean };
export type CambioDeUnidad = { unidad: string; campo: string; antes: string | null; despues: string | null };
export type ContratoNuevo = { contratista: string; partida: string; codigo: string | null; monto: string };
export type ContratoCerrado = { codigo: string | null; monto: string };
export type Advertencia = { unidad: string; tipo: "cliente_distinto"; en_base: string; en_documento: string };

export type DiffPorDestino = {
  planesNuevos: PlanNuevo[];
  planesCerrados: PlanCerrado[];
  unidadesCambios: CambioDeUnidad[];
  contratosNuevos: ContratoNuevo[];
  contratosCerrados: ContratoCerrado[];
  /** Pagos (gastos) que pasan de la versión cerrada del contrato a la nueva. */
  gastosReligados: number;
  advertencias: Advertencia[];
};

/**
 * DESPUÉS − ANTES de las cinco cifras del panel, como cadenas decimales
 * exactas (`restarDecimales`, escala 2 para dinero y 4 para `margen_pct`,
 * la escala de `numeric(7,4)` en `v_pyl`). `null` cuando falta alguno de
 * los dos lados. Revisión pre-entrega (task 034): antes el navegador
 * restaba dos `number` — la única resta de dinero en el cliente que llegaba
 * a pantalla, y justo la que el operador mira antes de "Confirmar".
 */
export type DeltaPyl = {
  egresos_totales: string | null;
  utilidad_neta: string | null;
  margen_pct: string | null;
  cobrado: string | null;
  ingresos_totales: string | null;
};

/** Un `canonico.terceros` que `_resolver_tercero()` va a crear al promover — task 039 Fase 1. */
export type ProveedorNuevo = {
  id: string;
  nombre: string;
};

export type ResultadoSimulacion = {
  antes: FilaPyl | null;
  despues: FilaPyl | null;
  conteos: ConteosPromocion;
  delta: DeltaPyl;
  /** Vacío si esta carga no menciona ningún proveedor que no exista ya en el catálogo. */
  proveedoresNuevos: ProveedorNuevo[];
  diff: DiffPorDestino;
};

function deltaDe(antes: FilaPyl | null, despues: FilaPyl | null): DeltaPyl {
  return {
    egresos_totales: restarDecimales(despues?.egresos_totales, antes?.egresos_totales),
    utilidad_neta: restarDecimales(despues?.utilidad_neta, antes?.utilidad_neta),
    margen_pct: restarDecimales(despues?.margen_pct, antes?.margen_pct, 4),
    cobrado: restarDecimales(despues?.cobrado, antes?.cobrado),
    ingresos_totales: restarDecimales(despues?.ingresos_totales, antes?.ingresos_totales),
  };
}

/**
 * Promueve de verdad dentro de una subtransacción y la revierte — el panel
 * de impacto. Nunca escribe en `canonico` de verdad, sin importar cómo
 * termine: `ingesta.simular_corrida()` siempre revierte, aunque el bloque
 * `aplicar_corrida()` de adentro haya tenido éxito.
 */
export async function simularCorrida(
  corridaId: string,
  usuarioId: string,
): Promise<ResultadoSimulacion> {
  // `::text` y no jsonb: el driver parsearía el jsonb con `JSON.parse` y
  // los `numeric` de v_pyl llegarían como `number`. `numerosComoTexto()`
  // los conserva como el decimal exacto que escribió Postgres — es lo que
  // `FilaPyl` declara y lo que `restarDecimales()` necesita (bug real en
  // producción del 6 al 9-sep-2026, ver `json-decimales.ts`).
  const [fila] = await db.execute<{ resultado: string }>(
    sql`select ingesta.simular_corrida(${corridaId}::uuid, ${usuarioId}::uuid)::text as resultado`,
  );
  const { antes, despues, conteos, proveedores_nuevos, planes_nuevos, contratos_nuevos, advertencias } = JSON.parse(
    numerosComoTexto(fila.resultado),
  ) as {
    antes: FilaPyl | null;
    despues: FilaPyl | null;
    conteos: {
      gastos: string;
      pagos_recibidos: string;
      plan_pagos?: string;
      unidades_venta?: string;
      contratos_obra?: string;
      efectos?: {
        planes_cerrados?: PlanCerrado[];
        unidades_cambios?: CambioDeUnidad[];
        contratos_cerrados?: ContratoCerrado[];
        gastos_religados?: string;
      };
    };
    proveedores_nuevos: ProveedorNuevo[] | null;
    planes_nuevos?: PlanNuevo[] | null;
    contratos_nuevos?: ContratoNuevo[] | null;
    advertencias?: Advertencia[] | null;
  };
  // `cuadra` es booleano en el JSON y `numerosComoTexto` no toca booleanos.
  return {
    antes,
    despues,
    conteos: {
      gastos: Number(conteos.gastos),
      pagos_recibidos: Number(conteos.pagos_recibidos),
      plan_pagos: Number(conteos.plan_pagos ?? 0),
      unidades_venta: Number(conteos.unidades_venta ?? 0),
      contratos_obra: Number(conteos.contratos_obra ?? 0),
    },
    delta: deltaDe(antes, despues),
    proveedoresNuevos: proveedores_nuevos ?? [],
    diff: {
      planesNuevos: planes_nuevos ?? [],
      planesCerrados: conteos.efectos?.planes_cerrados ?? [],
      unidadesCambios: conteos.efectos?.unidades_cambios ?? [],
      contratosNuevos: contratos_nuevos ?? [],
      contratosCerrados: conteos.efectos?.contratos_cerrados ?? [],
      gastosReligados: Number(conteos.efectos?.gastos_religados ?? 0),
      advertencias: advertencias ?? [],
    },
  };
}

/**
 * Promoción real: staging pasa a canónico y la corrida queda `promovida`.
 */
export async function promoverCorridaSql(
  corridaId: string,
  usuarioId: string,
): Promise<ConteosPromocion> {
  // Sin `efectos` (task 062): es el detalle para la simulación, no para el aviso de "listo".
  const [fila] = await db.execute<{ resultado: ConteosPromocion }>(
    sql`select ingesta.promover_corrida(${corridaId}::uuid, ${usuarioId}::uuid) - 'efectos' as resultado`,
  );
  return fila.resultado;
}
