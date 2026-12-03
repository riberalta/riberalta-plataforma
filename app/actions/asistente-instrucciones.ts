"use server";

import { revalidatePath } from "next/cache";
import { guardarInstrucciones } from "@/lib/queries/asistente-instrucciones";
import { requiereRol } from "@/lib/usuario";

/**
 * Guardar el bloque editable de instrucciones del asistente — task 038
 * Fase 3. Mismo candado que `/organizacion/equipo` y `/organizacion/
 * catalogos`: `requiereRol("owner", "admin")` primero, antes de tocar
 * `formData`, porque quien no administra ni siquiera debe llegar a
 * intentarlo.
 *
 * 🚨 Esta acción NUNCA toca `BLOQUE_FIJO` (`lib/asistente/agente.ts`): solo
 * inserta una fila en `canonico.asistente_instrucciones`, que
 * `construirSystemPrompt()` concatena SIEMPRE después del bloque fijo. Ver
 * task 038 §3.2 — es la única regla de seguridad de este task.
 */

export type ResultadoInstrucciones = { ok: true } | { ok: false; mensaje: string };

const LONGITUD_MAXIMA = 4000;

export async function guardarInstruccionesDelAsistente(
  previo: ResultadoInstrucciones | null,
  formData: FormData,
): Promise<ResultadoInstrucciones> {
  const { alcance } = await requiereRol("owner", "admin");

  const valor = formData.get("texto");
  const texto = typeof valor === "string" ? valor.trim() : "";

  if (!texto) {
    return { ok: false, mensaje: "El texto no puede estar vacío." };
  }
  if (texto.length > LONGITUD_MAXIMA) {
    return { ok: false, mensaje: `Máximo ${LONGITUD_MAXIMA} caracteres.` };
  }

  try {
    await guardarInstrucciones(alcance.organizacionId, alcance.usuarioId, texto);
  } catch (error) {
    console.error("[asistente-instrucciones] guardarInstruccionesDelAsistente", error);
    return { ok: false, mensaje: "No se pudo guardar. Intenta de nuevo." };
  }

  revalidatePath("/organizacion/asistente-instrucciones");
  // Segmento dinámico completo, sin conocer cada `proyectoId`: el bloque de
  // lectura de `/proyectos/[proyectoId]/asistente` (otro agente, task 038
  // Fase 3) tiene que reflejar la instrucción nueva en cualquier proyecto.
  revalidatePath("/proyectos/[proyectoId]/asistente", "page");

  return { ok: true };
}
