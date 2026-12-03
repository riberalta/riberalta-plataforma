"use client";

import { useEffect } from "react";
import { Alerta } from "@/components/ui/alerta";
import { Boton } from "@/components/ui/boton";

export default function ErrorAvisoDePrivacidad({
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
    <main className="mx-auto min-h-screen max-w-2xl px-6 py-12">
      <Alerta
        variante="crit"
        titulo="No se pudo cargar el aviso de privacidad"
        texto={
          <>
            Intenta de nuevo; si persiste, comparte el identificador{" "}
            <code className="font-mono">{error.digest ?? "sin digest"}</code>.
          </>
        }
      />
      <Boton variante="secundario" className="mt-4" onClick={() => retry()}>
        Intentar de nuevo
      </Boton>
    </main>
  );
}
