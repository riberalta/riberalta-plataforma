import Link from "next/link";
import { Boton } from "@/components/ui/boton";
import { cn } from "@/lib/cn";

/**
 * Ligas a los módulos del proyecto. Las seis existían desde hace fases
 * (Fase 6) pero se renderizaban `disabled` aunque las rutas ya funcionaban —
 * quick win del task 033, Fase 4: se habilitan de verdad.
 *
 * "Licencias" es la única que se queda con su nota fija: `v_licencias_
 * alerta` tiene cero filas mientras el cliente no entregue el formato con
 * vigencias, responsable y dependencia — la ruta funciona, pero no hay nada
 * que enseñar todavía.
 */
const ATAJOS = [
  { etiqueta: "Carga", ruta: "carga" },
  { etiqueta: "Egresos", ruta: "egresos" },
  { etiqueta: "Flujo", ruta: "flujo" },
  { etiqueta: "Capital", ruta: "capital" },
  { etiqueta: "Trazabilidad", ruta: "trazabilidad" },
] as const;

const ESTILO_ENLACE =
  "inline-flex min-h-9 items-center justify-center rounded-[6px] border border-border bg-elevated px-3 text-dato font-medium text-foreground transition-colors hover:bg-muted";

export function ADondeIr({ proyectoId }: { proyectoId: string }) {
  return (
    <section className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <h2 className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
        A dónde ir
      </h2>

      <div className="mt-3 flex flex-wrap gap-2">
        {ATAJOS.map((atajo) => (
          <Link
            key={atajo.etiqueta}
            href={`/proyectos/${proyectoId}/${atajo.ruta}`}
            className={cn(ESTILO_ENLACE)}
          >
            {atajo.etiqueta}
          </Link>
        ))}

        <Boton
          variante="secundario"
          disabled
          title="Pendiente del formato de licencias con vigencias y responsable"
        >
          Licencias · sin registrar
        </Boton>
      </div>
    </section>
  );
}
