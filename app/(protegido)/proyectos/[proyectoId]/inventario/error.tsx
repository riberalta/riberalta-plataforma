"use client";

import { useEffect } from "react";
import { Alerta } from "@/components/ui/alerta";
import { Boton } from "@/components/ui/boton";

export default function ErrorInventario({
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
        titulo="No se pudo cargar el inventario"
        texto={
          <>
            Algo falló al consultar las unidades de este proyecto. Intenta de
            nuevo; si persiste, comparte el identificador{" "}
            <code className="font-mono">{error.digest ?? "sin digest"}</code>.
            {/*
              Si la tabla aparece vacía justo después de que alguien haya
              tocado Settings → API en Supabase, el primer lugar donde mirar es
              la exposición de los esquemas `canonico` y `lectura` a PostgREST:
              guardar en ese panel la borra y la aplicación deja de leer sin
              aviso. Está documentado en el §15 del task 005.
            */}
          </>
        }
      />
      <Boton variante="secundario" onClick={() => retry()}>
        Intentar de nuevo
      </Boton>
    </div>
  );
}
