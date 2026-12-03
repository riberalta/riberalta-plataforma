import Link from "next/link";

/**
 * Bloque de transparencia sobre el system prompt del asistente — task 038,
 * Fase 3 (lectura). Vive dentro de `/proyectos/[proyectoId]/asistente`,
 * debajo de `<VinculacionTelegram>` (chat, Telegram, instrucciones — decidido
 * en el task doc §3.4): una sección más, mismo patrón visual que
 * `vinculacion-telegram.tsx`.
 *
 * Server Component: es de solo lectura, sin `useState`/Server Action propia
 * — el único elemento interactivo es el `<details>` nativo de HTML para
 * colapsar el bloque fijo (texto técnico largo, no hace falta que esté
 * siempre visible).
 *
 * La edición vive en `/organizacion/asistente-instrucciones` (otro agente,
 * task 038 Fase 3 en paralelo). Este componente solo enlaza ahí cuando
 * `puedeEditar` es `true` — nunca ejecuta la escritura.
 */
export function InstruccionesDelAsistente({
  bloqueFijo,
  instruccionesOrganizacion,
  puedeEditar,
}: {
  bloqueFijo: string;
  instruccionesOrganizacion: string | null;
  puedeEditar: boolean;
}) {
  return (
    <section className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <h2 className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
        Cómo responde este asistente
      </h2>
      <p className="mt-2 text-nota text-muted-foreground">
        Estas son las reglas que sigue el asistente al responder. Las de
        seguridad no se pueden editar; tu organización puede agregar
        instrucciones de tono.
      </p>

      <details className="mt-3">
        <summary className="cursor-pointer text-nota font-medium text-primary hover:underline">
          Ver reglas de seguridad
        </summary>
        <div className="mt-2 rounded-[6px] border bg-elevated p-3">
          <p className="text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
            Reglas de seguridad (no editables)
          </p>
          <p className="mt-1 whitespace-pre-wrap text-nota text-foreground">
            {bloqueFijo}
          </p>
        </div>
      </details>

      <div className="mt-3">
        <p className="text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
          Instrucciones adicionales de tu organización
        </p>
        {instruccionesOrganizacion !== null ? (
          <p className="mt-1 whitespace-pre-wrap text-dato text-foreground">
            {instruccionesOrganizacion}
          </p>
        ) : (
          <p className="mt-1 text-nota text-muted-foreground">
            Tu organización no ha agregado instrucciones adicionales.
          </p>
        )}
      </div>

      {puedeEditar && (
        <Link
          href="/organizacion/asistente-instrucciones"
          className="mt-3 inline-block text-nota font-medium text-primary hover:underline"
        >
          Editar instrucciones
        </Link>
      )}
    </section>
  );
}
