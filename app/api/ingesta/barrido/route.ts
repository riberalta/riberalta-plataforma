import { NextResponse } from "next/server";
import { correrBarrido } from "@/lib/ingesta/barrido";
import { secretosCoinciden } from "@/lib/ingesta/secreto";

/**
 * El barrido de reencolado — lo llama `pg_cron` vía `pg_net` cada 5 minutos
 * (migración `022`, task 022 A.8). No es pública: mismo secreto compartido
 * que `/api/ingesta/procesar`, leído desde `supabase_vault` en el job de SQL,
 * no escrito en `cron.job` — eso lo lee cualquiera.
 *
 * ✅ Probada contra producción el 3-sep-2026 (task 026, Fase 3): `pg_cron` →
 * `pg_net` → esta ruta responde `200` con el JSON de `correrBarrido()` cada
 * 5 minutos (`net._http_response`), y reencoló una corrida atorada real.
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
    console.error("[ingesta:barrido] INGESTA_SECRETO_INTERNO no está configurado.");
    return NextResponse.json({ error: "No configurado." }, { status: 500 });
  }

  const secretoRecibido = request.headers.get("x-ingesta-secreto");
  if (!secretoRecibido || !secretosCoinciden(secretoRecibido, secretoEsperado)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const resultado = await correrBarrido();
  return NextResponse.json(resultado);
}
