"use client";

import { useEffect } from "react";
import { Alerta } from "@/components/ui/alerta";
import { Boton } from "@/components/ui/boton";

export default function ErrorProforma({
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
      <Alerta
        variante="crit"
        titulo="No se pudo cargar el Proforma"
        texto={
          <>
            Algo falló al consultar la foto inicial de este proyecto y su
            comparación contra lo real. Intenta de nuevo; si persiste,
            comparte el identificador{" "}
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
