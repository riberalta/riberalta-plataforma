import Link from "next/link";

/**
 * `canonico.licencias` no tiene un solo renglón para este proyecto —o todos
 * los que tiene están marcados `no_aplica`, que la vista excluye a propósito.
 */
export function SinLicencias({
  proyectoId,
  puedeCargar,
}: {
  proyectoId: string;
  puedeCargar: boolean;
}) {
  return (
    <div className="rounded-card border border-dashed bg-card p-8 text-center">
      <p className="text-cuerpo font-semibold">
        Todavía no hay licencias registradas
      </p>
      <p className="mx-auto mt-2 max-w-prose text-nota text-muted-foreground">
        Aquí van los permisos y licencias del proyecto, con su vigencia y su
        responsable — captúralas aquí con «Nueva licencia» o desde la zona de
        carga, o pídele a quien administra que las dé de alta.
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
