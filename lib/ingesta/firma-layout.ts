import "server-only";

import { createHash } from "node:crypto";
import type { Libro } from "./libro.ts";
import { columnasRequeridas, type PerfilActivo, type PerfilMapeo } from "./perfil.ts";

/**
 * Detección de firma de layout — task 009 §"Existing Codebase Analysis"
 * hallazgo 1, resuelto aquí (task 022 Fase A, T2).
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ NO ES UN HASH DE ENCABEZADOS CONTRA UN ÍNDICE ÚNICO
 * ---------------------------------------------------------------------------
 * `ingesta.perfiles_mapeo.firma_layout` (text, con índice
 * `(organizacion_id, firma_layout) where activo`) sugiere una búsqueda por
 * igualdad: hashear el archivo subido y buscar la fila con ese hash. Eso
 * funcionaba para `ahuehuetes_v1`, cuyas hojas siempre empiezan en la fila 1.
 *
 * `modelo_financiero_ai_v1` (task 021) lo rompe: sus hojas traen encabezado en
 * la fila 4, y ese desplazamiento (`fila_encabezado`) **es conocimiento del
 * perfil**, no del archivo — no se puede calcular un hash de "los encabezados
 * de este archivo" sin saber antes en qué fila están, y saberlo es
 * precisamente lo que la detección tiene que resolver. Es un problema de
 * huevo y gallina que un hash de igualdad no puede resolver solo.
 *
 * Además, un archivo real trae más hojas que las que un perfil declara
 * (`modelo_financiero_ai_v1` exige 3 de las 19 pestañas del Modelo Financiero
 * AI): un hash de "todas las hojas del libro" nunca coincidiría con uno
 * calculado de "las hojas requeridas del perfil", y usar solo las requeridas
 * como firma del ARCHIVO exigiría ya saber cuáles son antes de tener un
 * candidato — el mismo problema, otra vez.
 *
 * **Se resuelve verificando, no hasheando**: por cada perfil activo de la
 * organización (hoy uno, mañana varios — la lista es corta por diseño, "el
 * mapeo es dato" implica pocos perfiles y muchos archivos, no al revés), se
 * comprueba si sus hojas requeridas están presentes y si sus columnas
 * requeridas aparecen en el encabezado que ESE perfil declara para cada hoja.
 * Es exactamente `verificar_layout()` de `etl_consolidado.py`, portado — la
 * misma promesa: **nunca se adivina una columna.**
 *
 * `firma_layout` se conserva y se puebla (`firmaDeHojasRequeridas()`) como
 * pista rápida y como lo que el nombre de la columna promete, pero la
 * detección real siempre corre la verificación completa contra el candidato
 * — un hash coincidente nunca es, por sí solo, suficiente para importar.
 */

/** Un hash estable de qué hojas exige un perfil, sin depender del orden. */
export function firmaDeHojasRequeridas(hojasRequeridas: readonly string[]): string {
  const canonico = JSON.stringify([...hojasRequeridas].sort());
  return createHash("sha256").update(canonico).digest("hex");
}

/**
 * Los encabezados de una hoja del libro, en la fila que el perfil declara.
 *
 * `null` si la hoja no está en el libro (la ausencia de una hoja requerida ya
 * se reporta aparte, con su propio mensaje) o si esa fila no tiene celdas.
 * Sin normalizar: comparación exacta contra lo que el perfil declara, incluido
 * el espacio final de `"Estimación "` — la misma disciplina que
 * `etl_consolidado.py::verificar_layout`, que tampoco normaliza.
 */
function encabezadosDe(
  libro: Libro,
  nombreHoja: string,
  filaEncabezado: number,
): ReadonlySet<string> | null {
  const hoja = libro.hojas.find((h) => h.nombre === nombreHoja);
  if (!hoja) return null;

  const fila = hoja.filas[filaEncabezado];
  if (!fila) return new Set();

  const encabezados = new Set<string>();
  for (const celda of fila) {
    if (celda === null || celda === "") continue;
    encabezados.add(String(celda));
  }
  return encabezados;
}

export type ResultadoVerificacion = { ok: true } | { ok: false; motivo: string };

/**
 * ¿Este libro tiene la forma que el perfil declara?
 *
 * Dos pasos, igual que en Python: primero las hojas requeridas (todas
 * presentes o se corta ahí, sin mirar columnas), después las columnas
 * requeridas de cada hoja que declare `columnas` — las de `uso:
 * "cifras_de_control"` como `Avance de Egresos` no declaran columnas y no se
 * verifican aquí; su presencia ya quedó cubierta por el primer paso.
 */
export function verificarLayout(
  libro: Libro,
  definicion: PerfilMapeo,
): ResultadoVerificacion {
  const nombresDelLibro = new Set(libro.hojas.map((h) => h.nombre));
  const faltantes = definicion.firma_layout.hojas_requeridas.filter(
    (hoja) => !nombresDelLibro.has(hoja),
  );
  if (faltantes.length > 0) {
    return {
      ok: false,
      motivo: `Faltan las hojas: ${faltantes.join(", ")}.`,
    };
  }

  const problemas: string[] = [];
  for (const hoja of definicion.hojas) {
    if (!hoja.columnas) continue;

    const presentes = encabezadosDe(libro, hoja.hoja, hoja.fila_encabezado ?? 0);
    // La hoja está en el libro (se verificó arriba si era requerida); si no
    // aparece aquí es porque no es requerida y tampoco vino en el archivo —
    // nada que verificar en ella.
    if (presentes === null) continue;

    const requeridas = columnasRequeridas(hoja);
    const ausentes = [...requeridas].filter((c) => !presentes.has(c));
    if (ausentes.length > 0) {
      problemas.push(`${hoja.hoja}: faltan ${ausentes.join(", ")}`);
    }
  }

  if (problemas.length > 0) {
    return {
      ok: false,
      motivo:
        `El layout no coincide con "${definicion.nombre}" v${definicion.version}: ` +
        problemas.join(" · "),
    };
  }

  return { ok: true };
}

export type ResultadoDeteccion =
  | { reconocido: true; perfil: PerfilActivo }
  | { reconocido: false; motivo: string };

/**
 * Busca, entre los perfiles activos de la organización, el que reconoce este
 * libro. El primero que verifica completo gana.
 *
 * ⚠️ **Si más de uno verificara, sería una ambigüedad y no una elección** —
 * pero no se resuelve aquí en silencio. Se cuenta cuántos verifican; más de
 * uno es motivo de `en_revision` igual que cero, porque promover contra el
 * perfil equivocado es peor que preguntar.
 */
export function detectarPerfil(
  libro: Libro,
  perfilesActivos: readonly PerfilActivo[],
): ResultadoDeteccion {
  const coinciden = perfilesActivos.filter(
    (perfil) => verificarLayout(libro, perfil.definicion).ok,
  );

  if (coinciden.length === 0) {
    return {
      reconocido: false,
      motivo:
        perfilesActivos.length === 0
          ? "Esta organización no tiene ningún perfil de mapeo activo."
          : `Ninguno de los ${perfilesActivos.length} perfil(es) activo(s) reconoce este archivo.`,
    };
  }

  if (coinciden.length > 1) {
    const nombres = coinciden.map((p) => `${p.nombre} v${p.version}`).join(", ");
    return {
      reconocido: false,
      motivo: `El archivo coincide con más de un perfil activo (${nombres}) — es una ambigüedad, no una elección automática.`,
    };
  }

  return { reconocido: true, perfil: coinciden[0]! };
}
