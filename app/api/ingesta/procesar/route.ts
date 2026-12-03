import { NextResponse } from "next/server";
import { esUuid } from "@/lib/ids";
import { procesarCorrida } from "@/lib/ingesta/extractor";
import { secretosCoinciden } from "@/lib/ingesta/secreto";

/**
 * Entrada del extractor — task 009 §8, task 022 A.7.
 *
 * No es pública ni acepta sesión de usuario: la dispara `subirDocumento()`
 * (Fase B) con un secreto compartido, y en su momento el barrido de
 * `pg_cron` (`lib/ingesta/barrido.ts`) llama a `procesarCorrida()`
 * directamente, sin pasar por esta ruta HTTP.
 *
 * 🚨 El `organizacionId` NO viaja en el cuerpo, a propósito. Un id de
 * inquilino que llega por la petición es un id que se puede cambiar, y esta
 * ruta no tiene sesión que lo contradiga. La organización sale de la corrida,
 * leída de la base dentro de `procesarCorrida()` vía `alcanceDeCorrida()`.
 *
 * ⚠️ No probada contra un despliegue real — mismo aviso que `extractor.ts`.
 */
/**
 * Task 062: una corrida de documento libre llama dos veces al modelo
 * (transcripción ~40 s y extracción ~15 s en un contrato de 6 páginas).
 * Con el tope por omisión, un escaneo largo se cortaba a la mitad.
 */
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  const secretoEsperado = process.env.INGESTA_SECRETO_INTERNO;
  if (!secretoEsperado) {
    console.error("[ingesta:procesar] INGESTA_SECRETO_INTERNO no está configurado.");
    return NextResponse.json({ error: "No configurado." }, { status: 500 });
  }

  const secretoRecibido = request.headers.get("x-ingesta-secreto");
  if (!secretoRecibido || !secretosCoinciden(secretoRecibido, secretoEsperado)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const cuerpo: unknown = await request.json().catch(() => null);
  const corridaId =
    cuerpo && typeof cuerpo === "object" && "corridaId" in cuerpo
      ? (cuerpo as { corridaId: unknown }).corridaId
      : null;

  if (typeof corridaId !== "string" || !esUuid(corridaId)) {
    return NextResponse.json({ error: "Falta corridaId, o no es un uuid válido." }, { status: 400 });
  }

  const resultado = await procesarCorrida(corridaId);
  return NextResponse.json(resultado, { status: resultado.ok ? 200 : 422 });
}
