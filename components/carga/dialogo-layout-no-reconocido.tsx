"use client";

import { Dialogo } from "@/components/ui/dialogo";

/**
 * "No reconocimos el formato de este archivo" — task 009 §9, task 022 B.5.
 *
 * ---------------------------------------------------------------------------
 * Versión acotada de lo que describía el task 009
 * ---------------------------------------------------------------------------
 * El diseño original decía "muestra la columna nueva y ofrece mapearla,
 * guarda la decisión y deja la corrida en revisión". Ese flujo —proponer un
 * mapeo de columnas nuevo, con o sin ayuda de un LLM— es la Fase E de este
 * task (el loop de aprendizaje), que sigue sin empezar. Lo que este diálogo
 * puede hacer hoy, con un solo perfil activo (`modelo_financiero_ai_v1`), es
 * decir con claridad que el archivo no coincidió con ningún perfil conocido
 * y por qué —el motivo que dejó `detectarPerfil()`
 * (`lib/ingesta/firma-layout.ts`) en `corridas.error_texto`— sin ofrecer un
 * mapeo manual que todavía no existe.
 *
 * Se abre cuando la corrida vive en `en_revision` con `renglones_leidos` en
 * cero — la señal de "nadie reconoció el layout" que documenta
 * `lib/carga.ts::esLayoutNoReconocido()`.
 */
export function DialogoLayoutNoReconocido({
  abierto,
  onCerrar,
  nombreArchivo,
  motivo,
}: {
  abierto: boolean;
  onCerrar: () => void;
  nombreArchivo: string;
  motivo: string | null;
}) {
  return (
    <Dialogo
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="No reconocimos el formato de este archivo"
    >
      <div className="space-y-3">
        <p className="text-dato text-foreground">
          <span className="font-medium">{nombreArchivo}</span> no coincide
          con ningún formato que este proyecto sepa leer todavía.
        </p>
        {motivo && (
          <p className="rounded-[6px] border bg-elevated p-2 text-nota text-muted-foreground">
            {motivo}
          </p>
        )}
        <p className="text-nota text-muted-foreground">
          Ningún dato de este archivo se importó. Comparte el archivo con
          quien administra la plataforma para revisar el formato.
        </p>
      </div>
    </Dialogo>
  );
}
