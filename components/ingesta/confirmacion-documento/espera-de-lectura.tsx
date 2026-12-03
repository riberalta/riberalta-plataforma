"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { consultarEstadoCorrida } from "@/app/actions/ingesta";

const CADA_MS = 3_000;

/**
 * Mientras el agente lee el documento (~1 min en un escaneo): pregunta el
 * estado cada 3 s con la misma acción que el polling de las tarjetas y, en
 * cuanto sale de "en proceso", vuelve a pintar la página. Task 062.
 */
export function EsperaDeLectura({ proyectoId, corridaId }: { proyectoId: string; corridaId: string }) {
  const router = useRouter();

  useEffect(() => {
    let vivo = true;
    const intervalo = setInterval(async () => {
      const corrida = await consultarEstadoCorrida(proyectoId, corridaId).catch(() => null);
      if (!vivo || !corrida) return;
      if (corrida.estado !== "pendiente" && corrida.estado !== "extrayendo") {
        clearInterval(intervalo);
        router.refresh();
      }
    }, CADA_MS);
    return () => {
      vivo = false;
      clearInterval(intervalo);
    };
  }, [proyectoId, corridaId, router]);

  return (
    <div role="status" className="flex items-center gap-3 rounded-card border bg-card p-4 text-dato shadow-[var(--shadow)]">
      <span className="size-3 animate-pulse rounded-full bg-primary" aria-hidden />
      El agente está leyendo el documento. Un escaneo tarda alrededor de un minuto; esta página se actualiza sola.
    </div>
  );
}
