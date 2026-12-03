import { seleccionarDe, type Alcance } from "@/lib/db/alcance";
import { usuariosInCanonico, vInventarioInLectura } from "@/lib/db/schema";

/**
 * Pruebas de TIPOS de la frontera de alcance — task 019, Fase 2 Task 2.3.
 *
 * ---------------------------------------------------------------------------
 * CÓMO FUNCIONA ESTE ARCHIVO
 * ---------------------------------------------------------------------------
 * No se ejecuta. **Se compila**, y esa es la prueba.
 *
 * Cada caso lleva `@ts-expect-error`, que invierte la aserción: TypeScript falla
 * si la línea de abajo **compila**. Así, `npm run typecheck` pasa solo mientras
 * el diseño de `lib/db/alcance.ts` siga impidiendo lo que dice impedir. El día
 * que alguien afloje la marca de `Alcance` o la restricción de `VistaAcotable`,
 * estos `@ts-expect-error` se quedan sin error que esperar y la batería se pone
 * en rojo — que es exactamente lo que se busca.
 *
 * Es la respuesta a la pregunta abierta del task 019 §8: **sí se puede expresar
 * en tipos, y sin volver la API insufrible de usar.**
 *
 * ---------------------------------------------------------------------------
 * 🚨 LO QUE ESTE ARCHIVO **NO** DEMUESTRA
 * ---------------------------------------------------------------------------
 * Que nadie pueda burlar la frontera **a propósito**. `algo as unknown as
 * Alcance` compila, y no hay diseño de tipos en TypeScript que lo impida: los
 * tipos se borran en runtime. Tampoco cubre a quien importe `db` directo y
 * escriba su propio `select` — de eso se encarga la regla de `eslint.config.mjs`
 * que prohíbe importar `@/lib/db` fuera de `lib/db/`.
 *
 * Lo que sí demuestra, que es el modo de falla real de este task: **que el
 * descuido no compila.** Olvidar el alcance, pasarlo mal, o consultar una vista
 * que no se puede acotar son errores de compilación, no consultas que devuelven
 * de más en silencio.
 *
 * La prueba de comportamiento —dos usuarios de organizaciones distintas contra
 * una base real— es `lib/pruebas-alcance.ts`, y es otra cosa. Ninguna de las dos
 * sustituye a la otra.
 * ---------------------------------------------------------------------------
 */

/** Un `Alcance` legítimo no se puede construir aquí; se finge para los casos. */
declare const alcance: Alcance;

// ---------------------------------------------------------------------------
// Candado 1 — `Alcance` no se puede fabricar desde fuera de `lib/db/alcance.ts`
// ---------------------------------------------------------------------------

// @ts-expect-error — le falta la marca privada, que no se exporta.
export const alcanceFalsificado: Alcance = {
  usuarioId: "00000000-0000-0000-0000-000000000000",
  organizacionId: "00000000-0000-0000-0000-000000000000",
  rolOrganizacion: "owner",
  proyectoIds: ["el-proyecto-de-otro-inquilino"],
};

// ---------------------------------------------------------------------------
// Candado 2 — no hay forma de consultar `lectura.*` sin alcance
// ---------------------------------------------------------------------------

// @ts-expect-error — sin `Alcance`, no hay consulta.
export const sinAlcance = seleccionarDe(vInventarioInLectura);

// @ts-expect-error — el alcance va primero; invertir el orden no cuela.
export const ordenInvertido = seleccionarDe(vInventarioInLectura, alcance);

// ---------------------------------------------------------------------------
// Candado 2 bis — solo se pueden consultar vistas acotables
// ---------------------------------------------------------------------------

// `canonico.usuarios` no tiene `proyecto_id`, así que no se puede acotar por
// proyecto y `VistaAcotable` la rechaza. Es la salvaguarda contra que alguien
// meta por esta puerta una tabla que la frontera no sabe filtrar.
// @ts-expect-error — no cumple `VistaAcotable`: le falta `proyectoId`.
export const tablaNoAcotable = seleccionarDe(alcance, usuariosInCanonico);

// ---------------------------------------------------------------------------
// El camino correcto SÍ compila, y conserva los tipos de la vista
// ---------------------------------------------------------------------------

/**
 * Sin `@ts-expect-error`: esto tiene que compilar. Si dejara de hacerlo, la API
 * se volvió inusable y el diseño hay que rehacerlo, no rodearlo.
 *
 * La segunda línea es la que prueba que **no se perdió la inferencia**: si
 * `seleccionarDe` devolviera filas sin tipar, `pctVendido` no existiría.
 */
export async function elCaminoCorrecto() {
  const filas = await seleccionarDe(alcance, vInventarioInLectura);
  return filas.map((fila) => ({
    proyecto: fila.proyectoId,
    pct: fila.pctVendido,
  }));
}
