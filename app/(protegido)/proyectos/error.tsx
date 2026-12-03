"use client";

import { useEffect } from "react";
import { Alerta } from "@/components/ui/alerta";
import { Boton } from "@/components/ui/boton";

/**
 * Fallback para lo verdaderamente inesperado: la consulta de proyectos
 * también falló (no solo las cifras, que ya se manejan en la propia página).
 *
 * Next redacta `error.message` de un Server Component en producción, así que
 * este componente no intenta distinguir el motivo — eso se resuelve en la
 * página misma, antes de que la excepción llegue aquí.
 */
export default function ErrorPortafolio({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="space-y-4">
      <h1 className="text-seccion font-semibold">Proyectos</h1>
      <Alerta
        variante="crit"
        titulo="No se pudo cargar el portafolio"
        texto={
          <>
            Algo falló al consultar tus proyectos. Intenta de nuevo; si
            persiste, comparte el identificador{" "}
            <code className="font-mono">{error.digest ?? "sin digest"}</code>.
          </>
        }
      />
      <Boton variante="secundario" onClick={() => retry()}>
        Intentar de nuevo
      </Boton>
    </div>
  );
}
