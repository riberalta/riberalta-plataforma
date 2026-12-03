"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { descartarCorrida } from "@/app/actions/ingesta";
import { Boton } from "@/components/ui/boton";
import { Dialogo } from "@/components/ui/dialogo";

/**
 * "Descartar" una corrida, con confirmación — task 026 Fase 1.
 *
 * Lo usan la tarjeta de módulo (para la corrida histórica que quedó en
 * "formato no reconocido" o en error) y la fila de la tabla de corridas
 * recientes. Es el mismo botón en los dos lugares a propósito: una sola
 * confirmación, un solo mensaje, una sola llamada a la acción.
 *
 * Confirma antes, porque es la primera acción sobre una corrida que la
 * cierra: no borra nada (ver `descartarCorrida()`), pero deja de aparecer
 * como la corrida vigente del módulo y eso conviene decirlo antes del clic.
 *
 * Tras descartar, `router.refresh()`: la tabla es un Server Component y la
 * tarjeta arranca con lo que el servidor mandó — el `revalidatePath` de la
 * acción ya invalidó la ruta, el refresh es lo que hace que esta pestaña lo
 * vea sin recargar a mano.
 */
export function BotonDescartar({
  proyectoId,
  corridaId,
  nombreArchivo,
  compacto = false,
}: {
  proyectoId: string;
  corridaId: string;
  nombreArchivo: string;
  /** En la tabla: botón fantasma y chico, sin robarle peso a la fila. */
  compacto?: boolean;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const [mensaje, setMensaje] = useState<string | null>(null);

  function confirmar() {
    iniciar(async () => {
      const resultado = await descartarCorrida(proyectoId, corridaId);
      if (!resultado.ok) {
        setMensaje(resultado.mensaje);
        return;
      }
      setMensaje(null);
      setAbierto(false);
      router.refresh();
    });
  }

  return (
    <>
      <Boton
        variante={compacto ? "fantasma" : "secundario"}
        className={compacto ? "min-h-7 px-2 text-nota" : undefined}
        onClick={() => setAbierto(true)}
      >
        Descartar
      </Boton>

      <Dialogo
        abierto={abierto}
        onCerrar={() => {
          if (pendiente) return;
          setAbierto(false);
          setMensaje(null);
        }}
        titulo="¿Descartar esta corrida?"
      >
        <div className="space-y-3">
          <p className="text-dato text-foreground">
            <span className="font-medium">{nombreArchivo}</span> dejará de
            aparecer como la corrida vigente de su módulo.
          </p>
          <p className="text-nota text-muted-foreground">
            No se borra nada: el archivo y el registro de la corrida se
            conservan, marcados como descartados. Si necesitas ese archivo
            en el proyecto, súbelo de nuevo cuando el formato esté resuelto.
          </p>
          {mensaje && (
            <p role="alert" className="text-nota text-danger">
              {mensaje}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Boton
              variante="fantasma"
              disabled={pendiente}
              onClick={() => {
                setAbierto(false);
                setMensaje(null);
              }}
            >
              Cancelar
            </Boton>
            <Boton variante="primario" disabled={pendiente} onClick={confirmar}>
              {pendiente ? "Descartando…" : "Sí, descartar"}
            </Boton>
          </div>
        </div>
      </Dialogo>
    </>
  );
}
