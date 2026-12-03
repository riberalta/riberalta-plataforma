import Link from "next/link";

/**
 * Ningún movimiento entra a `lectura.v_flujo_mensual` todavía — ni cobranza,
 * ni gastos vigentes, ni capital, ni préstamos. Distinto de "flujo en cero":
 * aquí no hay ni una fila que agregar.
 */
export function SinFlujo({
  proyectoId,
  puedeCargar,
}: {
  proyectoId: string;
  puedeCargar: boolean;
}) {
  return (
    <div className="rounded-card border border-dashed bg-card p-8 text-center">
      <p className="text-cuerpo font-semibold">
        Todavía no hay movimientos que armen un flujo
      </p>
      <p className="mx-auto mt-2 max-w-prose text-nota text-muted-foreground">
        El flujo mensual suma cobranza, gastos, capital y préstamos por mes —
        cuando se cargue el primer archivo con alguno de esos movimientos,
        aparece aquí.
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
