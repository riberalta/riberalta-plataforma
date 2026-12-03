import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * Portafolio | Pipeline — task 065 §3.1. Pestañas por liga (`?vista=`), sin
 * estado de cliente: la vista la decide el servidor, y a quien no administra
 * ni siquiera se le pinta la pestaña (el menú no es autorización; la página
 * tampoco le lista los proyectos de pipeline).
 */
export function PestanasPortafolio({
  vista,
  activos,
  enPipeline,
}: {
  vista: "portafolio" | "pipeline";
  activos: number;
  enPipeline: number;
}) {
  const pestanas = [
    { clave: "portafolio", etiqueta: "Portafolio", cuenta: activos, href: "/proyectos" },
    { clave: "pipeline", etiqueta: "Pipeline", cuenta: enPipeline, href: "/proyectos?vista=pipeline" },
  ] as const;

  return (
    <nav aria-label="Vistas de proyectos" className="flex gap-1 border-b">
      {pestanas.map((p) => {
        const actual = p.clave === vista;
        return (
          <Link
            key={p.clave}
            href={p.href}
            aria-current={actual ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex min-h-10 items-center gap-2 border-b-2 px-3 text-dato font-medium transition-colors",
              actual
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {p.etiqueta}
            <span className="rounded-[6px] bg-muted px-1.5 text-micro tabular-nums text-muted-foreground">{p.cuenta}</span>
          </Link>
        );
      })}
    </nav>
  );
}
