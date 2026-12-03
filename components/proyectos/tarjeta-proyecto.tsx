import Link from "next/link";
import { FranjaLicencias } from "@/components/proyectos/franja-licencias";
import { PistaVendido } from "@/components/proyectos/pista-vendido";
import { FilaDato } from "@/components/ui/fila-dato";
import { etiquetaFase, etiquetaTipo } from "@/lib/etiquetas";
import { formatoEntero, formatoMoneda } from "@/lib/formato";
import type {
  InventarioProyecto,
  LicenciaConAlerta,
  ValorProyecto,
} from "@/lib/queries/lectura";
import type { ProyectoVisible } from "@/lib/queries/tenancy";

/**
 * Una tarjeta por proyecto, en el orden fijo del wireframe: nombre · tipo ·
 * fase · cuatro montos · línea de unidades · barra · % vendido · franja de
 * licencias · botón Abrir. No se reordena porque se vea mejor.
 */
export function TarjetaProyecto({
  proyecto,
  valor,
  inventario,
  licencias,
  portadaUrl,
}: {
  proyecto: Pick<ProyectoVisible, "id" | "nombre" | "tipo" | "fase" | "portadaRuta">;
  valor: ValorProyecto;
  inventario: InventarioProyecto;
  licencias: readonly LicenciaConAlerta[];
  /** Task 049: URL firmada por la página; si falta, la ruta protegida de siempre. */
  portadaUrl?: string;
}) {
  return (
    <article className="tarjeta-premium elevable group/proyecto flex flex-col gap-3 overflow-hidden rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      {proyecto.portadaRuta && (
        // Task 046: la portada sale de `/proyectos/[id]/portada`, que comprueba
        // el alcance y redirige a una URL firmada — la tarjeta nunca ve la ruta.
        <Link
          href={`/proyectos/${proyecto.id}`}
          className="-mx-4 -mt-4 block aspect-[16/9] overflow-hidden bg-elevated"
          tabIndex={-1}
          aria-hidden
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada de Supabase detrás de una ruta propia; next/image necesitaría remotePatterns para algo que ya se sirve redimensionado */}
          <img
            // `?v=` cambia cuando se reemplaza la portada: el redirect cacheado
            // (5 min, privado) de la anterior nunca se reutiliza.
            src={portadaUrl ?? `/proyectos/${proyecto.id}/portada?v=${proyecto.portadaRuta.split("/").pop()}`}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-[1200ms] ease-out group-hover/proyecto:scale-[1.05] motion-reduce:transition-none motion-reduce:group-hover/proyecto:scale-100"
          />
        </Link>
      )}
      <div>
        <h3 className="font-display text-[1.45rem] font-medium leading-tight">{proyecto.nombre}</h3>
        <p className="text-nota text-muted-foreground">
          {etiquetaTipo(proyecto.tipo)} · {etiquetaFase(proyecto.fase)}
        </p>
      </div>

      <dl className="divide-y divide-border/60">
        <FilaDato etiqueta="Valor" valor={formatoMoneda(valor.valor_total)} />
        <FilaDato etiqueta="Vendido" valor={formatoMoneda(valor.vendido)} />
        <FilaDato
          etiqueta="Por vender"
          valor={formatoMoneda(valor.por_vender)}
        />
        <FilaDato etiqueta="Cobrado" valor={formatoMoneda(valor.cobrado)} />
      </dl>

      <p className="text-nota text-muted-foreground">
        {formatoEntero(inventario.unidades_venta)} unidades ·{" "}
        {formatoEntero(inventario.vendidas)} vendidas ·{" "}
        {formatoEntero(inventario.disponibles)} disponibles
      </p>

      {/* Sustituye a `BarraAvance` en la misma posición del wireframe (task
          027): una sola barra para un solo número. La de antes rellenaba
          `?? 0` cuando no había dato; `PistaVendido` deja la pista vacía. */}
      <PistaVendido pct={inventario.pct_vendido} />

      <FranjaLicencias licencias={licencias} />

      <Link
        href={`/proyectos/${proyecto.id}`}
        className="mt-auto inline-flex min-h-9 items-center justify-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
      >
        Abrir
      </Link>
    </article>
  );
}
