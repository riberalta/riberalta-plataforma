"use client";

import { useState } from "react";
import { VisorPdf } from "@/components/inventario/visor-pdf";
import { abrirEnPestanaNueva, prefierePestanaNueva } from "@/lib/cliente/abrir-pdf";

/**
 * "Ver · Descargar" de un documento de proyecto (licencia, contrato de obra)
 * — task 060. Para una celda de tabla: "Ver" abre el mismo `VisorPdf` del
 * expediente (task 059) con ese único documento, o pestaña nueva en iOS y
 * pantallas angostas; "Descargar" es la ruta sin `?ver=1`.
 *
 * Las URLs las arma aquí con ids, nunca con el nombre del archivo: la ruta
 * `…/documento/[id]` revalida sesión, proyecto y (para contratos de obra)
 * que el usuario vea el contrato.
 */
export function EnlaceDocumento({
  proyectoId,
  documentoId,
  nombre,
}: {
  proyectoId: string;
  documentoId: string;
  nombre: string;
}) {
  const rutaDescarga = `/proyectos/${proyectoId}/documento/${documentoId}`;
  const ruta = `${rutaDescarga}?ver=1`;
  const [abierto, setAbierto] = useState(false);

  function ver() {
    if (prefierePestanaNueva()) {
      abrirEnPestanaNueva(ruta);
      return;
    }
    setAbierto(true);
  }

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-dato">
      <button
        type="button"
        onClick={ver}
        aria-label={`Ver ${nombre}`}
        title={nombre}
        className="rounded-[2px] text-primary underline underline-offset-2 hover:text-foreground"
      >
        Ver
      </button>
      <span aria-hidden className="text-muted-foreground">
        ·
      </span>
      <a
        href={rutaDescarga}
        aria-label={`Descargar ${nombre}`}
        className="rounded-[2px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
      >
        Descargar
      </a>
      <VisorPdf
        documentos={[{ id: documentoId, nombre, ruta, rutaDescarga }]}
        indice={abierto ? 0 : null}
        onCambiar={() => undefined}
        onCerrar={() => setAbierto(false)}
      />
    </span>
  );
}
