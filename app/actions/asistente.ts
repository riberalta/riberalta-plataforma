"use server";

import {
  responderAlAsistente,
  type MensajeDelChat,
} from "@/lib/asistente/agente";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * El asistente conversacional — task 024, Fase 1. Sesión y alcance primero
 * (sin RLS, es la frontera — regla 5 de CLAUDE.md), igual que cualquier otra
 * Server Action de este proyecto: el `proyectoId` que llega del cliente no
 * es de fiar por sí solo, se confirma contra `proyectosVisibles(alcance)`
 * antes de dejarlo entrar al catálogo de herramientas.
 *
 * Sin streaming todavía (Fase 2 de task 024): el cliente espera la
 * respuesta completa.
 */
export async function preguntarAlAsistente(
  proyectoId: string,
  historial: MensajeDelChat[],
): Promise<{ texto: string; herramientasUsadas: string[] }> {
  const { alcance } = await requiereSesion();

  const proyectos = await proyectosVisibles(alcance);
  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) {
    throw new Error("Proyecto no encontrado o fuera de tu alcance.");
  }

  return responderAlAsistente(alcance, proyectoId, historial);
}
