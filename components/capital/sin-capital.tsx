import Link from "next/link";

/**
 * Ni una fila en `canonico.inversionistas` para este proyecto — distinto de
 * "hay socios pero sin aportaciones", que sí tabula (aportado/distribuido en
 * $0.00, MOIC en "—"). Aquí no hay ni el compromiso capturado.
 */
export function SinCapital({
  proyectoId,
  puedeCargar,
}: {
  proyectoId: string;
  puedeCargar: boolean;
}) {
  return (
    <div className="rounded-card border border-dashed bg-card p-8 text-center">
      <p className="text-cuerpo font-semibold">
        Todavía no hay socios capturados
      </p>
      <p className="mx-auto mt-2 max-w-prose text-nota text-muted-foreground">
        El cap table se arma con el compromiso de capital de cada socio —
        cuando se cargue un archivo con esa información, aparecen aquí.
      </p>
      {puedeCargar && (
        <Link
          href={`/proyectos/${proyectoId}/carga`}
          className="mt-4 inline-flex min-h-9 items-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
        >
          Ir a la zona de carga
        </Link>
      )}
    </div>
  );
}
