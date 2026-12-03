import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ETIQUETA_ESTADO_TARJETA, VARIANTE_ESTADO_TARJETA } from "@/components/carga/estado-tarjeta";
import { estadoDeTarjeta, INFO_MODULOS_CARGA } from "@/lib/carga";
import { formatoEntero, formatoFecha } from "@/lib/formato";
import type { CorridaConDocumento } from "@/lib/queries/ingesta";

const ETIQUETA_MODULO = new Map(INFO_MODULOS_CARGA.map((m) => [m.modulo, m.etiqueta]));

/**
 * Archivo, perfil, estado y los conteos de una corrida — task 010
 * `EncabezadoCorrida`, task 022 Fase D.1.
 *
 * Server Component: nada aquí cambia sin recargar la página, y cada acción
 * de la pantalla ya revalida su ruta.
 */
export function EncabezadoCorrida({
  corrida,
  perfil,
  proyectoId,
}: {
  corrida: CorridaConDocumento;
  perfil: { nombre: string; version: number } | null;
  proyectoId: string;
}) {
  const estado = estadoDeTarjeta(corrida);

  return (
    <div className="space-y-3">
      <Link
        href={`/proyectos/${proyectoId}/carga`}
        className="text-nota text-muted-foreground underline underline-offset-2 hover:text-foreground"
      >
        ← Volver a Carga
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-seccion font-semibold" title={corrida.nombreArchivo}>
            {corrida.nombreArchivo}
          </h1>
          <p className="text-nota text-muted-foreground">
            {corrida.modulo ? (ETIQUETA_MODULO.get(corrida.modulo) ?? corrida.modulo) : "Módulo desconocido"}
            {perfil && ` · ${perfil.nombre} v${perfil.version}`}
          </p>
        </div>
        <Badge texto={ETIQUETA_ESTADO_TARJETA[estado]} variante={VARIANTE_ESTADO_TARJETA[estado]} />
      </div>

      {corrida.errorTexto && (
        <p className="rounded-[6px] border border-destructive/30 bg-destructive/10 p-3 text-dato text-destructive">
          {corrida.errorTexto}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 rounded-card border bg-card p-4 shadow-[var(--shadow)] sm:grid-cols-5">
        <div>
          <dt className="text-micro uppercase tracking-[.08em] text-muted-foreground">Leídos</dt>
          <dd className="text-titulo font-semibold tabular-nums">{formatoEntero(corrida.renglonesLeidos)}</dd>
        </div>
        <div>
          <dt className="text-micro uppercase tracking-[.08em] text-muted-foreground">Cuadran</dt>
          <dd className="text-titulo font-semibold tabular-nums">{formatoEntero(corrida.renglonesOk)}</dd>
        </div>
        <div>
          <dt className="text-micro uppercase tracking-[.08em] text-muted-foreground">Dudosos</dt>
          <dd className="text-titulo font-semibold tabular-nums">{formatoEntero(corrida.renglonesDuda)}</dd>
        </div>
        <div>
          <dt className="text-micro uppercase tracking-[.08em] text-muted-foreground">Iniciada</dt>
          <dd className="text-dato">{formatoFecha(corrida.iniciadaEn)}</dd>
        </div>
        <div>
          <dt className="text-micro uppercase tracking-[.08em] text-muted-foreground">Terminada</dt>
          <dd className="text-dato">{formatoFecha(corrida.terminadaEn)}</dd>
        </div>
      </dl>
    </div>
  );
}
