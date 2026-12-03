"use client";

import { Dialogo } from "@/components/ui/dialogo";

/**
 * "Ya se subió este archivo" — task 009 §9, task 022 B.5.
 *
 * Se abre cuando `subirDocumento()` responde `duplicado: true`: el candado
 * de archivo por SHA-256 (`app/actions/ingesta.ts`) encontró el mismo
 * archivo, byte por byte, y no creó nada nuevo. `corridaId` puede venir
 * `null` — pasa cuando el original vive en un proyecto fuera del alcance de
 * quien sube ahora (el índice único de la base lo atrapó, pero no hay una
 * corrida que este usuario pueda ver para enlazar).
 */
export function DialogoDuplicado({
  abierto,
  onCerrar,
  nombreArchivo,
  corridaId,
}: {
  abierto: boolean;
  onCerrar: () => void;
  nombreArchivo: string;
  corridaId: string | null;
}) {
  return (
    <Dialogo abierto={abierto} onCerrar={onCerrar} titulo="Este archivo ya se subió">
      <div className="space-y-3">
        <p className="text-dato text-foreground">
          <span className="font-medium">{nombreArchivo}</span> es byte por
          byte el mismo archivo que ya se cargó antes, así que no se vuelve a
          procesar.
        </p>
        <p className="text-nota text-muted-foreground">
          {corridaId
            ? "Si el archivo tiene cambios que esperabas ver, verifica que sea la versión correcta y vuelve a intentarlo."
            : "Ese archivo se subió a otro proyecto al que no tienes acceso desde aquí."}
        </p>
      </div>
    </Dialogo>
  );
}
