// Relativos y con extensión, no `@/lib/…`: este módulo lo carga
// `lib/probar-asistente.ts` con `node --conditions=react-server
// --experimental-strip-types`, que no conoce el alias `@/`. Mismo motivo que
// `lib/queries/lectura.ts`, del que depende — y por lo que este archivo
// tampoco lleva `server-only`: es la misma decisión, por la misma razón.
import type { Alcance } from "../db/alcance.ts";
import { conVentaRegistrada } from "../cobranza.ts";
import {
  capitalDelProyecto,
  cobranzaMensual,
  cobranzaPorUnidad,
  egresosPorPartida,
  inventarioDelProyecto,
  pylDelProyecto,
  realVsPresupuesto,
  valorDelProyecto,
} from "../queries/lectura.ts";

/**
 * El catálogo de herramientas del asistente — task 024, Fase 1.
 *
 * "El trabajo no es el agente: es el catálogo" (`capa_de_inteligencia.md`).
 * Cada herramienta envuelve una función que **ya existe** en
 * `lib/queries/lectura.ts`: ponerle un esquema JSON encima, no escribir
 * lógica nueva. Ninguna sabe sumar ni calcular — cada una devuelve
 * exactamente lo que su función ya trae, en JSON, para que el modelo
 * **cite**, nunca **componga**.
 *
 * `alcance` y `proyectoId` se cierran sobre `ejecutar()` en el momento de
 * construir el catálogo (`catalogoDeHerramientas()`), nunca se le piden al
 * modelo como parámetro — el modelo no decide de qué proyecto ni con qué
 * alcance está preguntando, eso ya lo resolvió la sesión y la ruta antes de
 * que el catálogo exista.
 *
 * Ninguna herramienta recibe parámetros del modelo (`parametros` vacío):
 * cada una devuelve su dominio completo (todas las partidas, todos los
 * meses, todos los socios) y es el modelo quien filtra al leer — filtrar
 * texto ya recibido es lo que hace un lector, no una cifra nueva.
 */

/**
 * Forma neutral (`name`/`description`/`parametros`, JSON Schema), sin
 * importar el SDK del proveedor aquí: este módulo es probable con `node` a
 * secas y no necesita saber si el modelo se llama por OpenRouter, Anthropic
 * directo o cualquier otro — `lib/asistente/agente.ts` es quien traduce esto
 * al formato exacto que pida el proveedor en turno.
 */
export type DefinicionDeHerramienta = {
  name: string;
  description: string;
  parametros: {
    type: "object";
    properties: Record<string, never>;
    additionalProperties: false;
  };
};

export type HerramientaDelCatalogo = {
  definicion: DefinicionDeHerramienta;
  ejecutar: () => Promise<unknown>;
};

const ESQUEMA_VACIO = {
  type: "object",
  properties: {},
  additionalProperties: false,
} as const;

/**
 * El catálogo completo, cerrado sobre un `Alcance` y un proyecto — task 024
 * §2.2. Ocho herramientas: las cinco candidatas originales del task doc más
 * `pyl_del_proyecto` y `capital_del_proyecto`, que la Fase 1 encontró
 * faltantes contra las preguntas financieras más obvias ("¿cuál es la
 * utilidad?", "¿quién ha aportado capital?") y que `capa_de_inteligencia.md`
 * ya mencionaba en prosa sin ponerlas en la lista concreta.
 */
export function catalogoDeHerramientas(
  alcance: Alcance,
  proyectoId: string,
): HerramientaDelCatalogo[] {
  return [
    {
      definicion: {
        name: "valor_del_proyecto",
        description:
          "El valor total del proyecto, lo vendido, lo por vender, lo cobrado y lo por cobrar. " +
          "Úsala para preguntas generales de '¿cómo va el proyecto?', '¿cuánto llevamos vendido?' " +
          "o '¿cuánto hemos cobrado?'.",
        parametros: ESQUEMA_VACIO,
      },
      ejecutar: () => valorDelProyecto(alcance, proyectoId),
    },
    {
      definicion: {
        name: "pyl_del_proyecto",
        description:
          "Ingresos, egresos, utilidad neta y margen del proyecto (el estado de resultados). " +
          "Úsala para '¿cuál es la utilidad?', '¿cuánto es el margen?' o '¿vamos ganando o perdiendo?'. " +
          "Si el usuario no tiene permiso para ver costos, egresos/utilidad/margen llegan en null — " +
          "dilo así, no lo trates como cero.",
        parametros: ESQUEMA_VACIO,
      },
      ejecutar: () => pylDelProyecto(alcance, proyectoId),
    },
    {
      definicion: {
        name: "inventario_del_proyecto",
        description:
          "Cuántas unidades tiene el proyecto, cuántas vendidas/apartadas/disponibles, el % vendido " +
          "y el precio por m² ponderado. Úsala para '¿cuántas unidades quedan?', '¿qué % llevamos " +
          "vendido?' o '¿cuál es el precio por metro?'.",
        parametros: ESQUEMA_VACIO,
      },
      ejecutar: () => inventarioDelProyecto(alcance, proyectoId),
    },
    {
      definicion: {
        name: "egresos_por_partida",
        description:
          "Los gastos del proyecto agrupados por partida (Obra, Terreno, Ventas, etc.), con el " +
          "monto erogado de cada una. Úsala para '¿en qué se ha gastado?' o '¿cuánto llevamos en Obra?'.",
        parametros: ESQUEMA_VACIO,
      },
      ejecutar: () => egresosPorPartida(alcance, proyectoId),
    },
    {
      definicion: {
        name: "real_vs_presupuesto",
        description:
          "Lo presupuestado contra lo erogado por partida, con el % ejercido. Úsala para " +
          "'¿vamos arriba o abajo del presupuesto?' o '¿qué partida se está saliendo de control?'. " +
          "Si el proyecto no tiene presupuesto cargado, `presupuestado` llega en null en todas las " +
          "filas — dilo así, no asumas que es cero.",
        parametros: ESQUEMA_VACIO,
      },
      ejecutar: () => realVsPresupuesto(alcance, proyectoId),
    },
    {
      definicion: {
        name: "cobranza_mensual",
        description:
          "Lo programado y lo recibido de cobranza, mes a mes. Úsala para '¿cómo va la cobranza " +
          "este mes?', '¿en qué mes se cobró más?' o preguntas sobre un mes en particular.",
        parametros: ESQUEMA_VACIO,
      },
      ejecutar: () => cobranzaMensual(alcance, proyectoId),
    },
    {
      definicion: {
        name: "cobranza_por_unidad",
        description:
          "El avance de cobro de cada unidad con venta registrada (cliente, precio, cobrado, por " +
          "cobrar) y, contra el calendario pactado en su contrato, `debia_a_hoy` (lo que debía " +
          "haber pagado a la fecha) y `diferencia` (cobrado − debía: negativo = atraso, positivo = " +
          "adelanto). Úsala para preguntas sobre un cliente o una unidad en particular, sobre quién " +
          "debe, quién va atrasado o adelantado, o cuánto es el atraso. Un `por_cobrar` negativo " +
          "es sobrepago, no deuda — dilo así si aparece. Si `debia_a_hoy` llega en null, esa unidad " +
          "no tiene calendario pactado cargado — dilo así, no lo trates como al corriente. " +
          "`tiene_contrato` dice si el PDF del contrato está en el expediente de la unidad.",
        parametros: ESQUEMA_VACIO,
      },
      // `cobranzaPorUnidad()` trae las unidades disponibles también, y en
      // esas el "por cobrar" es el precio de lista completo — se leería como
      // cartera vencida sin serlo. Mismo filtro que ya aplica el resumen del
      // proyecto (task 033, `panel-cobranza.tsx`): solo unidades con venta
      // registrada.
      ejecutar: async () =>
        conVentaRegistrada(await cobranzaPorUnidad(alcance, proyectoId)),
    },
    {
      definicion: {
        name: "capital_del_proyecto",
        description:
          "El cap table del proyecto: cada socio, cuánto comprometió, cuánto ha aportado, cuánto " +
          "se le ha distribuido y su MOIC. Úsala para '¿quién ha aportado capital?', '¿cuánto " +
          "comprometió [socio]?' o preguntas sobre inversionistas.",
        parametros: ESQUEMA_VACIO,
      },
      ejecutar: () => capitalDelProyecto(alcance, proyectoId),
    },
  ];
}
