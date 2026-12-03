"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import type { Cuenta, Partida, ReglaDeRuteo, Tercero } from "@/lib/queries/catalogos";
import { TablaCuentas } from "./tabla-cuentas";
import { TablaPartidas } from "./tabla-partidas";
import { TablaReglasRuteo } from "./tabla-reglas-ruteo";
import { TablaTerceros } from "./tabla-terceros";

const PESTANAS = [
  { id: "cuentas", etiqueta: "Cuentas y alias" },
  { id: "partidas", etiqueta: "Partidas" },
  { id: "terceros", etiqueta: "Terceros" },
  { id: "reglas", etiqueta: "Reglas de ruteo" },
] as const;

type IdPestana = (typeof PESTANAS)[number]["id"];

export function PestanasCatalogos({
  cuentas,
  partidas,
  terceros,
  reglas,
  perfiles,
}: {
  cuentas: readonly Cuenta[];
  partidas: readonly Partida[];
  terceros: readonly Tercero[];
  reglas: readonly ReglaDeRuteo[];
  perfiles: readonly { id: string; nombre: string }[];
}) {
  const [activa, setActiva] = useState<IdPestana>("cuentas");

  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b" role="tablist">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={activa === p.id}
            onClick={() => setActiva(p.id)}
            className={cn(
              "border-b-2 px-3 py-2 text-dato font-medium transition-colors",
              activa === p.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {p.etiqueta}
          </button>
        ))}
      </div>

      {activa === "cuentas" && <TablaCuentas cuentas={cuentas} />}
      {activa === "partidas" && <TablaPartidas partidas={partidas} />}
      {activa === "terceros" && <TablaTerceros terceros={terceros} />}
      {activa === "reglas" && <TablaReglasRuteo reglas={reglas} perfiles={perfiles} />}
    </div>
  );
}
