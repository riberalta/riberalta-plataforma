import { responderAlAsistenteEnFlujo } from "@/lib/asistente/agente";
import { serializarEvento, validarHistorial } from "@/lib/asistente/protocolo";
import { esUuid } from "@/lib/ids";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { sesionActual } from "@/lib/usuario";

/**
 * El asistente conversacional, en streaming — task 024, Fase 2.
 *
 * Es una ruta HTTP y no una Server Action porque una Server Action devuelve
 * un valor completo y el chat necesita tokens conforme llegan (§2.3 del
 * task doc dejó abierta esa elección "si el streaming lo pide"; lo pide).
 * La Server Action `preguntarAlAsistente()` sigue existiendo para quien no
 * necesite streaming.
 *
 * Mismo orden que toda Server Action de este proyecto (regla 5 de
 * CLAUDE.md: sin RLS, esto ES la frontera): sesión → `Alcance` → el
 * `proyectoId` que manda el cliente se confirma contra
 * `proyectosVisibles(alcance)` antes de que exista el catálogo de
 * herramientas. El modelo nunca recibe ni elige proyecto ni organización.
 *
 * `middleware.ts` ya exige sesión de Supabase en `/api/asistente` (solo
 * excluye `api/ingesta`), así que una petición sin cookie no llega aquí;
 * el 401 de abajo es la segunda capa, para cuando la sesión existe pero no
 * tiene perfil activo.
 *
 * El cuerpo de la respuesta es NDJSON (`protocolo.ts`). Un error a media
 * respuesta viaja como evento `error` dentro del mismo stream — a esas
 * alturas el `200` ya salió y no hay otro canal.
 */
export async function POST(request: Request): Promise<Response> {
  const sesion = await sesionActual();
  if (sesion.estado !== "ok") {
    return Response.json({ mensaje: "Tu sesión expiró. Recarga la página." }, { status: 401 });
  }
  const { alcance } = sesion;

  const cuerpo: unknown = await request.json().catch(() => null);
  const { proyectoId, historial } =
    cuerpo && typeof cuerpo === "object"
      ? (cuerpo as { proyectoId?: unknown; historial?: unknown })
      : { proyectoId: undefined, historial: undefined };

  if (typeof proyectoId !== "string" || !esUuid(proyectoId)) {
    return Response.json({ mensaje: "Falta el proyecto." }, { status: 400 });
  }

  const validacion = validarHistorial(historial);
  if (!validacion.ok) {
    return Response.json({ mensaje: validacion.mensaje }, { status: 400 });
  }

  // 404 y no 403, igual que las páginas del proyecto: para quien no lo
  // alcanza, el proyecto no existe.
  const proyectos = await proyectosVisibles(alcance);
  if (!proyectos.some((p) => p.id === proyectoId)) {
    return Response.json({ mensaje: "Proyecto no encontrado." }, { status: 404 });
  }

  const codificador = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controlador) {
      const emitir = (evento: Parameters<typeof serializarEvento>[0]): void => {
        controlador.enqueue(codificador.encode(serializarEvento(evento)));
      };
      try {
        await responderAlAsistenteEnFlujo(alcance, proyectoId, validacion.historial, emitir);
      } catch (error) {
        // Al servidor sí le importa el detalle (una key faltante, la API
        // caída); al usuario no le sirve y podría traer texto del proveedor.
        // El mensaje de error no lleva datos financieros: es el error, no
        // el resultado de una herramienta.
        console.error(
          "[asistente] falla al responder:",
          error instanceof Error ? error.message : error,
        );
        emitir({
          tipo: "error",
          mensaje: "El asistente no pudo responder ahora mismo. Intenta de nuevo en un momento.",
        });
      } finally {
        controlador.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      // Vercel/Nginx: no acumular el cuerpo antes de mandarlo.
      "X-Accel-Buffering": "no",
    },
  });
}
