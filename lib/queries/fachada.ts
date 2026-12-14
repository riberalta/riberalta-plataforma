import { and, eq } from "drizzle-orm";
import { seleccionarDe, seleccionarEn, type Alcance } from "../db/alcance.ts";
import { fachadasInCanonico, unidadesVentaInCanonico, vFachadaUnidadesInLectura } from "../db/schema.ts";
import {
  cruzarClaves,
  lugarDeUnidad,
  validarGeometria,
  type GeometriaFachada,
  type UnidadGeo,
} from "../fachada/geometria.ts";
import { ubicacionDeClave, type UbicacionDeUnidad } from "../fachada/ubicacion.ts";

/**
 * Lecturas de la fachada comercial (migración 051, task 066 Fase 4). Solo por
 * las puertas de `lib/db/alcance.ts`: la geometría es una tabla de `canonico`
 * (`seleccionarEn`) y lo que se pinta sobre ella es una vista de `lectura`
 * (`seleccionarDe`). Ninguna cifra se calcula aquí: `pct_cobrado`, `cobrado` y
 * `por_cobrar` ya vienen de la vista (regla 2).
 */

/** Una fachada leída y validada, con la procedencia que guardó quien la subió. */
export type FachadaDelProyecto = {
  id: string;
  proyectoId: string;
  geometria: GeometriaFachada;
  fuenteRef: unknown;
  actualizadoEn: string;
};

/** Qué hay guardado de la fachada de un proyecto: nada, algo que no pasa el validador, o una fachada válida. */
export type LecturaFachada =
  | { estado: "sin_fachada" }
  | { estado: "invalida" }
  | { estado: "ok"; fachada: FachadaDelProyecto };

/**
 * Lee la fachada y distingue "no hay" de "hay pero no es válida" (un JSON
 * escrito por fuera de `fachada:subir`): la pantalla dice cosas distintas. El
 * detalle de la invalidez se queda en el log del servidor, nunca en la pantalla.
 */
export async function leerFachada(alcance: Alcance, proyectoId: string): Promise<LecturaFachada> {
  const filas = await seleccionarEn(
    alcance,
    fachadasInCanonico,
    eq(fachadasInCanonico.proyectoId, proyectoId),
  ).limit(1);
  const fila = filas[0];
  if (!fila) return { estado: "sin_fachada" };

  const validada = validarGeometria(fila.geometria);
  if (!validada.ok) {
    console.error(
      `[fachada] La geometría guardada del proyecto ${proyectoId} no pasa el validador: ${validada.errores.slice(0, 5).join(" | ")}`,
    );
    return { estado: "invalida" };
  }
  return {
    estado: "ok",
    fachada: {
      id: fila.id,
      proyectoId: fila.proyectoId,
      geometria: validada.geometria,
      fuenteRef: fila.fuenteRef,
      actualizadoEn: fila.actualizadoEn,
    },
  };
}

/**
 * La geometría de la fachada del proyecto, validada, o `null` si el proyecto no
 * tiene fachada, no se alcanza, o lo guardado no pasa el validador (ver `leerFachada`
 * para distinguirlos).
 */
export async function fachadaDelProyecto(
  alcance: Alcance,
  proyectoId: string,
): Promise<FachadaDelProyecto | null> {
  const lectura = await leerFachada(alcance, proyectoId);
  return lectura.estado === "ok" ? lectura.fachada : null;
}

/**
 * Las unidades del proyecto con lo que la fachada pinta (estatus, precio,
 * cobrado, por cobrar, % cobrado, m² de contrato, cliente), por `clave`: la
 * llave hacia `geometria.unidades`. Vacío si el proyecto no se alcanza.
 */
export async function unidadesDeFachada(alcance: Alcance, proyectoId: string) {
  return seleccionarDe(
    alcance,
    vFachadaUnidadesInLectura,
    eq(vFachadaUnidadesInLectura.proyectoId, proyectoId),
  ).orderBy(vFachadaUnidadesInLectura.clave);
}

async function unidadesConLugar(alcance: Alcance, proyectoId: string, fachada: FachadaDelProyecto) {
  const filas = await unidadesDeFachada(alcance, proyectoId);
  const unidades: ((typeof filas)[number] & { lugar: UnidadGeo | null })[] = filas.map((f) => ({
    ...f,
    lugar: f.clave === null ? null : lugarDeUnidad(fachada.geometria, f.clave),
  }));
  return { fachada, unidades, cruce: cruzarClaves(fachada.geometria, filas) };
}

/**
 * Lo que necesita la pantalla: la geometría, cada unidad de la vista con su
 * lugar (emparejado por clave NORMALIZADA, no exacta) y el cruce de claves
 * ("sin lugar en la geometría" / "lugar sin unidad"). `null` si no hay fachada
 * (o no es válida).
 */
export async function fachadaConUnidades(alcance: Alcance, proyectoId: string) {
  const fachada = await fachadaDelProyecto(alcance, proyectoId);
  return fachada ? unidadesConLugar(alcance, proyectoId, fachada) : null;
}

/** Como `fachadaConUnidades`, pero distingue "sin fachada" de "geometría inválida". */
export async function fachadaConUnidadesYEstado(alcance: Alcance, proyectoId: string) {
  const lectura = await leerFachada(alcance, proyectoId);
  if (lectura.estado === "sin_fachada") return { estado: "sin_fachada" } as const;
  if (lectura.estado === "invalida") return { estado: "invalida" } as const;
  return { estado: "ok", ...(await unidadesConLugar(alcance, proyectoId, lectura.fachada)) } as const;
}

/**
 * Los proyectos del alcance que tienen una fachada cargada (para mostrar la
 * pestaña "Fachada" solo ahí). Una fila por proyecto por la restricción única.
 *
 * Es de la navegación: si la tabla aún no existe (migración 051 sin aplicar en esa
 * base) devuelve vacío y deja constancia en el log; todo otro error se relanza.
 * ⚠️ Es solo un cinturón, NO una licencia para desplegar antes de la migración:
 * `schema.ts` ya trae `unidades_venta.fachada_clave` (051) y `cobrado_especie` /
 * `aportadas` (050), así que otras lecturas de fila completa (p. ej.
 * `documentos-libres.ts`) fallan con 42703 sin ellas. El merge va SOLO después de
 * aplicar 050, 051 y 052 en producción y correr `db:pull`. `seleccionarEn` trae la fila entera (no deja
 * elegir columnas); son pocas filas, pero el JSON de la geometría viaja. Si
 * llegara a pesar, el remedio es una vista `lectura.*` con solo `proyecto_id`.
 */
export async function proyectosConFachada(alcance: Alcance): Promise<Set<string>> {
  try {
    const filas = await seleccionarEn(alcance, fachadasInCanonico);
    return new Set(filas.map((f) => f.proyectoId));
  } catch (error) {
    // TODO: quitar este `catch` cuando la migración 051 esté aplicada en producción.
    // Solo se traga "la relación no existe" (42P01); es un cinturón, no un plan de despliegue;
    // cualquier otro fallo (permisos, conexión) debe verse, no ocultarse.
    const codigo =
      (error as { code?: string }).code ?? (error as { cause?: { code?: string } }).cause?.code;
    if (codigo !== "42P01") throw error;
    console.error("[fachada] La tabla canonico.fachadas aún no existe en esta base (migración 051):", error);
    return new Set();
  }
}

/**
 * ¿Es "la relación o la columna no existe" (42P01 / 42703)? Solo un cinturón: el
 * orden correcto es aplicar 050, 051 y 052 en producción + `db:pull` ANTES del merge
 * (sin ellas fallan otras lecturas que este `catch` no cubre, como las de fila
 * completa de `unidades_venta`). Aquí evita que una ficha o el resumen se caigan
 * si aun así se desfasa.
 */
function esRelacionFaltante(error: unknown): boolean {
  const codigo = (error as { code?: string }).code ?? (error as { cause?: { code?: string } }).cause?.code;
  // 42P01: la tabla/vista no existe; 42703: falta una columna (`unidades_venta.fachada_clave`).
  return codigo === "42P01" || codigo === "42703";
}

/**
 * La clave de fachada de una unidad de venta SI la fachada del proyecto la
 * ubica; `null` si el proyecto no tiene fachada, la unidad no tiene clave, o la
 * geometría no le da lugar. Es lo que decide si la ficha muestra "Ver en la
 * fachada". Dos lecturas por las puertas: la unidad (su clave) y la fachada
 * del proyecto.
 */
export async function claveEnFachadaDeUnidad(
  alcance: Alcance,
  proyectoId: string,
  unidadVentaId: string,
): Promise<string | null> {
  try {
    // La tabla, no la vista: `v_fachada_unidades` calcula la cobranza de todo el
    // proyecto y aquí solo hace falta la clave (la misma que la vista expone:
    // `fachada_clave`, o la etiqueta si no hay).
    const [fila] = await seleccionarEn(
      alcance,
      unidadesVentaInCanonico,
      and(eq(unidadesVentaInCanonico.proyectoId, proyectoId), eq(unidadesVentaInCanonico.id, unidadVentaId)),
    ).limit(1);
    const clave = fila ? (fila.fachadaClave ?? fila.etiqueta) : null;
    if (!clave) return null;
    const fachada = await fachadaDelProyecto(alcance, proyectoId);
    if (!fachada) return null;
    return lugarDeUnidad(fachada.geometria, clave) ? clave : null;
  } catch (error) {
    // TODO: quitar este `catch` cuando la migración 051 esté aplicada en producción.
    if (!esRelacionFaltante(error)) throw error;
    console.error("[fachada] La fachada aún no existe en esta base (migración 051):", error);
    return null;
  }
}

/**
 * Lo que necesita la miniatura del resumen: la geometría y las unidades con su
 * lugar, o `null` si no hay fachada (o no es válida, o la 051 no está aplicada).
 */
export async function fachadaParaMiniatura(alcance: Alcance, proyectoId: string) {
  try {
    return await fachadaConUnidades(alcance, proyectoId);
  } catch (error) {
    // TODO: quitar este `catch` cuando la migración 051 esté aplicada en producción.
    if (!esRelacionFaltante(error)) throw error;
    console.error("[fachada] La fachada aún no existe en esta base (migración 051):", error);
    return null;
  }
}

/**
 * Dónde está una unidad según la geometría (cuerpo, nivel, orden, terraza,
 * vistas), para el asistente. `null` si el proyecto está fuera del alcance, no
 * tiene fachada o la clave no tiene lugar: las tres se ven igual, para no
 * revelar si un proyecto ajeno existe. Sin cifras: solo geometría.
 */
export async function ubicacionDeUnidad(
  alcance: Alcance,
  proyectoId: string,
  clave: string,
): Promise<UbicacionDeUnidad | null> {
  try {
    const fachada = await fachadaDelProyecto(alcance, proyectoId);
    return fachada ? ubicacionDeClave(fachada.geometria, clave) : null;
  } catch (error) {
    // TODO: quitar este `catch` cuando la migración 051 esté aplicada en producción
    // (junto con los de `claveEnFachadaDeUnidad` y `fachadaParaMiniatura`).
    // Que el texto del error (SQL) no llegue al modelo: se responde "no encontrada".
    if (!esRelacionFaltante(error)) throw error;
    console.error("[fachada] La fachada aún no existe en esta base (migración 051):", error);
    return null;
  }
}
