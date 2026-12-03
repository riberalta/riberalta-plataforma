import Link from "next/link";
import { BotonDescartar } from "@/components/carga/boton-descartar";
import { ETIQUETA_ESTADO_TARJETA, VARIANTE_ESTADO_TARJETA } from "@/components/carga/estado-tarjeta";
import { PanelDeImpacto } from "@/components/ingesta/panel-de-impacto";
import { Badge } from "@/components/ui/badge";
import { estadoDeTarjeta } from "@/lib/carga";
import { VERSION_INTERPRETACION, type Interpretacion } from "@/lib/documentos-libres/interpretar";
import { formatoFechaHora } from "@/lib/formato";
import type { CorridaConDocumento } from "@/lib/queries/ingesta";
import { EsperaDeLectura } from "./espera-de-lectura";
import { FormularioCorrecciones } from "./formulario-correcciones";
import { ETIQUETA_TIPO, LoQueEntendi } from "./lo-que-entendi";

/**
 * La lectura de un documento — task 062 §3.6. Tres bloques: lo que entendí,
 * corrige o decide, y así cambia la base (con "Sí, es correcto: aplicar").
 * Mismo lugar que la bandeja de revisión de una hoja (`carga/[corridaId]`).
 */

function interpretacionDe(corrida: CorridaConDocumento): Interpretacion | null {
  const i = corrida.interpretacion as Interpretacion | null;
  return i && i.version === VERSION_INTERPRETACION ? i : null;
}

export function VistaDocumento({
  proyectoId,
  corrida,
  opera,
  renglones,
  unidades,
  partidas,
}: {
  proyectoId: string;
  corrida: CorridaConDocumento;
  opera: boolean;
  /** Renglones de la corrida y cuántos siguen `propuesto` — el mismo candado que `aplicar_corrida`. */
  renglones: { total: number; propuestos: number };
  unidades: readonly { id: string; etiqueta: string }[];
  partidas: readonly { id: string; nombre: string }[];
}) {
  const estado = estadoDeTarjeta(corrida);
  const interpretacion = interpretacionDe(corrida);
  const abiertas = interpretacion?.dudas.filter((d) => !d.resuelta).length ?? 0;
  const bloqueado = abiertas > 0 || renglones.propuestos > 0 || renglones.total === 0;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          href={`/proyectos/${proyectoId}/carga`}
          className="text-nota text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          ← Volver a Carga
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-seccion font-semibold" title={corrida.nombreArchivo}>
              {corrida.nombreArchivo}
            </h1>
            <p className="text-nota text-muted-foreground">
              Documento leído{interpretacion ? ` · ${ETIQUETA_TIPO[interpretacion.tipo] ?? interpretacion.tipo}` : ""}
              {corrida.modelo ? ` · leído con ${corrida.modelo}` : ""}
            </p>
          </div>
          <Badge texto={ETIQUETA_ESTADO_TARJETA[estado]} variante={VARIANTE_ESTADO_TARJETA[estado]} />
        </div>
      </div>

      {estado === "en_proceso" && <EsperaDeLectura proyectoId={proyectoId} corridaId={corrida.id} />}

      {estado === "error" && (
        <p className="rounded-card border border-destructive/30 bg-destructive/10 p-4 text-dato text-destructive">
          No se pudo leer: {corrida.errorTexto ?? "sin detalle"}. Puedes volver a subir el mismo archivo desde Carga
          para leerlo otra vez.
        </p>
      )}

      {estado === "rechazada" && (
        <p className="text-nota text-muted-foreground">
          Esta lectura se descartó{corrida.terminadaEn ? ` el ${formatoFechaHora(corrida.terminadaEn)}` : ""}. No se
          aplicó nada. Si el documento sí era correcto, vuelve a subirlo para leerlo otra vez.
        </p>
      )}

      {interpretacion && (estado === "en_revision" || estado === "promovida") && (
        <LoQueEntendi proyectoId={proyectoId} documentoId={corrida.documentoId} interpretacion={interpretacion} />
      )}

      {interpretacion && estado === "en_revision" && opera && (
        <>
          <FormularioCorrecciones
            proyectoId={proyectoId}
            corridaId={corrida.id}
            interpretacion={interpretacion}
            unidades={unidades}
            partidas={partidas}
          />
          <PanelDeImpacto
            proyectoId={proyectoId}
            corridaId={corrida.id}
            modoDocumento
            bloqueado={bloqueado}
            motivoBloqueo={
              bloqueado
                ? renglones.total === 0 && abiertas === 0
                  ? "Esta lectura no tiene nada que aplicar."
                  : "Resuelve los puntos por revisar (arriba) y guarda las correcciones antes de ver cómo cambia la base."
                : null
            }
          />
          <div className="flex justify-end">
            <BotonDescartar proyectoId={proyectoId} corridaId={corrida.id} nombreArchivo={corrida.nombreArchivo} />
          </div>
        </>
      )}

      {estado === "en_revision" && !opera && (
        <p className="text-nota text-muted-foreground">Tu rol en este proyecto no puede aplicar documentos.</p>
      )}

      {estado === "promovida" && (
        <p className="rounded-card border border-success/30 bg-success/10 p-4 text-dato text-success">
          Aplicado el {formatoFechaHora(corrida.promovidaEn)}. La base ya refleja este documento.
        </p>
      )}
    </div>
  );
}
