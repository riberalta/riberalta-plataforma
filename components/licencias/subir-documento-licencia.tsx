"use client";

import { useRouter } from "next/navigation";
import { useActionState, useCallback, useState } from "react";
import { useFormStatus } from "react-dom";
import { guardarLicencia, type ResultadoDocumento } from "@/app/actions/documentos";
import { useEnvioConSubida } from "@/lib/cliente/subida-directa";
import { Boton } from "@/components/ui/boton";

/**
 * "Subir PDF" en la fila de una licencia que todavía no tiene documento —
 * task 060 §3.4. Misma Server Action que el formulario (`guardarLicencia`),
 * pero con `licenciaId`: liga el archivo a la licencia existente en vez de
 * crear una. El archivo aquí sí es obligatorio: sin él no hay nada que ligar.
 * Sube directo a Storage (`useEnvioConSubida`) y la acción recibe `subida_*`.
 */
export function SubirDocumentoLicencia({
  proyectoId,
  licenciaId,
}: {
  proyectoId: string;
  licenciaId: string;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  // Cerrar y refrescar viven en la acción misma, no en un efecto (ver
  // `formulario-licencia.tsx`).
  const [resultado, accion] = useActionState<ResultadoDocumento | null, FormData>(
    async (previo, datos) => {
      const r = await guardarLicencia(previo, datos);
      if (r.ok) {
        setAbierto(false);
        router.refresh();
      }
      return r;
    },
    null,
  );
  const { enviar, subiendo, errorSubida } = useEnvioConSubida(
    accion,
    useCallback(() => ({ destino: "proyecto" as const, proyectoId }), [proyectoId]),
  );

  if (!abierto) {
    return (
      <Boton variante="fantasma" className="min-h-7 px-2" onClick={() => setAbierto(true)}>
        Subir PDF
      </Boton>
    );
  }

  return (
    <form onSubmit={enviar} className="inline-flex flex-wrap items-center gap-2">
      <input type="hidden" name="proyectoId" value={proyectoId} />
      <input type="hidden" name="licenciaId" value={licenciaId} />
      <input type="hidden" name="origen" value="formulario" />
      <input
        type="file"
        name="archivo"
        required
        accept=".pdf,.jpg,.jpeg,.png,.webp"
        aria-label="Documento de la licencia"
        className="max-w-[14rem] text-dato text-foreground file:mr-2 file:rounded-[6px] file:border file:border-border file:bg-elevated file:px-2 file:py-1 file:text-dato file:text-foreground"
      />
      <BotonEnviar subiendo={subiendo} />
      <Boton variante="fantasma" className="min-h-7 px-2" onClick={() => setAbierto(false)}>
        Cancelar
      </Boton>
      {errorSubida && (
        <span role="alert" className="text-nota text-destructive">
          {errorSubida}
        </span>
      )}
      {resultado && !resultado.ok && (
        <span role="alert" className="text-nota text-destructive">
          {resultado.mensaje}
        </span>
      )}
    </form>
  );
}

function BotonEnviar({ subiendo }: { subiendo: boolean }) {
  // `useFormStatus` cubre la transición de la acción; la subida a Storage
  // ocurre antes y llega por prop.
  const { pending } = useFormStatus();
  return (
    <Boton
      type="submit"
      variante="secundario"
      className="min-h-7 px-2"
      disabled={subiendo || pending}
    >
      {subiendo ? "Subiendo…" : pending ? "Guardando…" : "Enviar"}
    </Boton>
  );
}
