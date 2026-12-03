import "server-only";

import { after } from "next/server";

/**
 * Sacado de `app/actions/ingesta.ts` en el task 062 para que también lo use
 * la carga libre de documentos (`app/actions/documentos-libres.ts`). No puede
 * vivir exportado desde un archivo `"use server"`: ahí cualquier export es una
 * acción que el navegador puede invocar.
 *
 * Ver el encabezado de `app/actions/ingesta.ts` ("No espera a que la corrida
 * termine") para por qué es `after()` y no un `fetch` suelto.
 */

/**
 * Dispara el extractor sin esperarlo desde la respuesta al usuario — ver el
 * docstring de arriba. Nunca lanza: un fallo aquí se registra y la corrida
 * queda para que el barrido la recoja, no para que la Server Action falle
 * después de haber devuelto éxito al navegador.
 */
export function dispararProcesamiento(corridaId: string): void {
  after(async () => {
    const base = process.env.NEXT_PUBLIC_APP_URL;
    const secreto = process.env.INGESTA_SECRETO_INTERNO;
    if (!base || !secreto) {
      console.error(
        "[ingesta] Falta NEXT_PUBLIC_APP_URL o INGESTA_SECRETO_INTERNO — " +
          `no se pudo disparar /api/ingesta/procesar para la corrida ${corridaId}. ` +
          "El barrido de pg_cron la tomará en su siguiente vuelta.",
      );
      return;
    }

    try {
      const respuesta = await fetch(`${base}/api/ingesta/procesar`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-ingesta-secreto": secreto,
        },
        body: JSON.stringify({ corridaId }),
      });
      if (!respuesta.ok) {
        console.error(
          `[ingesta] /api/ingesta/procesar respondió ${respuesta.status} para la corrida ${corridaId}.`,
        );
      }
    } catch (error) {
      console.error(`[ingesta] Falló el disparo directo de la corrida ${corridaId}`, error);
    }
  });
}
