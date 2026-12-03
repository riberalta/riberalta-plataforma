import Link from "next/link";
import { Badge, type VarianteBadge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { formatoFecha } from "@/lib/formato";
import { ETIQUETA_ESTATUS, type EstatusPipeline } from "@/lib/proyectos-nuevos/pipeline";
import type { ProyectoVisible } from "@/lib/queries/tenancy";

/**
 * La pestaña Pipeline — task 065 §3.1. Prospectos, en pausa y descartados,
 * con el motivo a la vista: "para recordarnos por qué lo cancelamos". No hay
 * cifras de portafolio aquí, a propósito: un prospecto no suma a nada.
 */

const VARIANTE: Readonly<Record<Exclude<EstatusPipeline, "activo">, VarianteBadge>> = {
  prospecto: "revision",
  en_pausa: "por_vencer",
  descartado: "disponible",
};

const FILTROS = [
  { clave: "todos", etiqueta: "Todos" },
  { clave: "prospecto", etiqueta: "Prospectos" },
  { clave: "en_pausa", etiqueta: "En pausa" },
  { clave: "descartado", etiqueta: "Descartados" },
] as const;

export type FiltroPipeline = (typeof FILTROS)[number]["clave"];

export function esFiltroPipeline(valor: string | undefined): valor is FiltroPipeline {
  return FILTROS.some((f) => f.clave === valor);
}

export function ListaPipeline({ proyectos, filtro }: { proyectos: readonly ProyectoVisible[]; filtro: FiltroPipeline }) {
  const visibles = filtro === "todos" ? proyectos : proyectos.filter((p) => p.estatusPipeline === filtro);
  const cuenta = (clave: FiltroPipeline) =>
    clave === "todos" ? proyectos.length : proyectos.filter((p) => p.estatusPipeline === clave).length;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por estatus">
        {FILTROS.map((f) => (
          <Link
            key={f.clave}
            href={f.clave === "todos" ? "/proyectos?vista=pipeline" : `/proyectos?vista=pipeline&estatus=${f.clave}`}
            aria-current={filtro === f.clave ? "true" : undefined}
            className={cn(
              "inline-flex min-h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-nota",
              filtro === f.clave ? "border-primary/40 bg-primary/10 text-primary" : "bg-elevated text-muted-foreground hover:text-foreground",
            )}
          >
            {f.etiqueta} <span className="tabular-nums">{cuenta(f.clave)}</span>
          </Link>
        ))}
      </div>

      {visibles.length === 0 ? (
        <p className="rounded-card border bg-card p-6 text-nota text-muted-foreground">
          {proyectos.length === 0
            ? "Todavía no hay proyectos en evaluación. Da de alta un prospecto con «+ Nuevo proyecto»: sirve para guardar terrenos y negocios en underwriting, y los descartados con su motivo."
            : "No hay proyectos con este estatus."}
        </p>
      ) : (
        <ul className="divide-y rounded-card border bg-card">
          {visibles.map((p) => {
            const estatus = p.estatusPipeline as Exclude<EstatusPipeline, "activo">;
            return (
              <li key={p.id}>
                <Link
                  href={`/proyectos/${p.id}/ficha`}
                  className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-elevated sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{p.nombre}</p>
                    <p className="truncate text-nota text-muted-foreground">
                      {p.ubicacion ?? "Sin ubicación"}
                      {p.motivoEstatus ? ` · ${p.motivoEstatus}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {p.estatusCambiadoEn && (
                      <span className="text-micro text-muted-foreground">desde {formatoFecha(p.estatusCambiadoEn.slice(0, 10))}</span>
                    )}
                    <Badge texto={ETIQUETA_ESTATUS[estatus]} variante={VARIANTE[estatus]} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
