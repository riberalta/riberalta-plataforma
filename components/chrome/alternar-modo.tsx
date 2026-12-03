"use client";

import { useState, useTransition } from "react";
import { alternarModo, type Modo } from "@/app/actions/preferencias";

/**
 * Cambia entre modo oscuro y claro.
 *
 * Fija `data-mode` en el cliente de inmediato para que el cambio no espere al
 * viaje al servidor, y en paralelo persiste la cookie. El primer render ya viene
 * con el modo correcto desde el servidor, así que no hay destello.
 */
export function AlternarModo({ modoInicial }: { modoInicial: Modo }) {
  const [modo, setModo] = useState<Modo>(modoInicial);
  const [, iniciar] = useTransition();

  function cambiar() {
    const nuevo: Modo = modo === "dark" ? "light" : "dark";
    document.documentElement.dataset.mode = nuevo;
    setModo(nuevo);
    iniciar(() => {
      void alternarModo(nuevo);
    });
  }

  return (
    <button
      type="button"
      onClick={cambiar}
      aria-label={`Cambiar a modo ${modo === "dark" ? "claro" : "oscuro"}`}
      className="rounded-[6px] border border-primary/35 bg-primary/10 px-3 py-2 text-dato font-medium text-primary hover:bg-primary/18"
    >
      {modo === "dark" ? "Modo claro" : "Modo oscuro"}
    </button>
  );
}
