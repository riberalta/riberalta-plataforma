"use client";

import { useState, useTransition } from "react";
import { activarProyecto, desvincularTelegram, iniciarVinculacionTelegram } from "@/app/actions/telegram";
import { Boton } from "@/components/ui/boton";
import { FormaAccion } from "@/components/ui/forma-accion";
import type { VinculacionTelegram } from "@/lib/queries/telegram";

/**
 * Bloque de estado de vinculación con Telegram — task 037 Fase 2. Vive
 * dentro de `/proyectos/[proyectoId]/asistente`, debajo del `<ChatAsistente>`
 * (decidido con Alex el 7-sep-2026, §2/§3 del task): una sección más del
 * documento, no un modal ni un widget flotante — mismo criterio que
 * `chat-asistente.tsx`.
 *
 * `vinculacionInicial` viene del server component (`page.tsx`) para evitar
 * una segunda consulta a `vinculacionDeUsuario()` en el cliente. Después de
 * "Activar aquí" y "Desvincular" no hay estado local que reconciliar: las
 * dos acciones llaman `revalidatePath()` sobre esta misma ruta, así que
 * Next vuelve a renderizar `page.tsx` en el servidor y este componente
 * recibe la prop ya actualizada — el mismo patrón que
 * `components/equipo/tabla-equipo.tsx` con su prop `usuarios`. Solo
 * "Vincular Telegram" necesita estado propio (`deepLink`), porque
 * `iniciarVinculacionTelegram()` no cambia nada que la prop ya refleje: el
 * `chat_id` sigue en `null` hasta que el usuario complete `/start` en
 * Telegram.
 */
export function VinculacionTelegram({
  proyectoId,
  vinculacionInicial,
}: {
  proyectoId: string;
  vinculacionInicial: VinculacionTelegram | null;
}) {
  const vinculacion = vinculacionInicial;
  // Equivalente a `estaVinculado()` de `lib/queries/telegram.ts`, repetido
  // aquí en vez de importado: ese módulo lleva `import "server-only"` (y trae
  // `@/lib/db` consigo), así que importar cualquier valor en tiempo de
  // ejecución desde un componente de cliente lo arrastraría al bundle del
  // navegador. Solo el tipo `VinculacionTelegram` cruza la frontera (`import
  // type`, se descarta en la compilación).
  const vinculado = vinculacion !== null && vinculacion.chatId !== null;

  if (!vinculado) {
    return (
      <SeccionVinculacion>
        <BotonVincular proyectoId={proyectoId} />
      </SeccionVinculacion>
    );
  }

  if (vinculacion?.proyectoActivoId === proyectoId) {
    return (
      <SeccionVinculacion>
        <p className="text-dato text-foreground">
          Vinculado a Telegram y activo en este proyecto.
        </p>
        <FormaAccion
          accion={desvincularTelegram}
          campos={{}}
          etiqueta="Desvincular"
          etiquetaEnCurso="Desvinculando…"
          variante="fantasma"
        />
      </SeccionVinculacion>
    );
  }

  return (
    <SeccionVinculacion>
      <p className="text-dato text-foreground">
        Tu Telegram está vinculado a otro proyecto.
      </p>
      <FormaAccion
        accion={activarProyecto}
        campos={{ proyectoId }}
        etiqueta="Activar aquí"
        etiquetaEnCurso="Activando…"
      />
    </SeccionVinculacion>
  );
}

function SeccionVinculacion({ children }: { children: React.ReactNode }) {
  return (
    <section className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <h2 className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
        Telegram
      </h2>
      <div className="mt-2 flex flex-col items-start gap-2">{children}</div>
    </section>
  );
}

function BotonVincular({ proyectoId }: { proyectoId: string }) {
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enCurso, iniciarTransicion] = useTransition();

  function alHacerClick(): void {
    setError(null);
    iniciarTransicion(async () => {
      const resultado = await iniciarVinculacionTelegram(proyectoId);
      if (resultado.ok && resultado.deepLink) {
        setDeepLink(resultado.deepLink);
      } else {
        setError(resultado.mensaje ?? "No se pudo generar el link.");
      }
    });
  }

  if (deepLink) {
    return (
      <div className="flex flex-col items-start gap-1">
        <a
          href={deepLink}
          target="_blank"
          rel="noreferrer"
          className="text-dato font-medium text-primary hover:underline"
        >
          Abrir Telegram para vincular
        </a>
        <p className="text-micro text-muted-foreground">
          Expira en 10 minutos — genera uno nuevo si tarda más.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <Boton onClick={alHacerClick} disabled={enCurso}>
        {enCurso ? "Generando…" : "Vincular Telegram"}
      </Boton>
      {error && (
        <p role="alert" className="text-micro text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
