import Link from "next/link";

/**
 * Ninguna cuenta tiene movimiento todavía — ni un gasto ni un pago con
 * `cuenta_id`. Distinto de "cuenta con saldo cero": aquí no hay ni una fila
 * en `lectura.v_caja_por_cuenta`, así que no hay nada que tabular.
 */
export function SinCaja({
  proyectoId,
  puedeCargar,
}: {
  proyectoId: string;
  puedeCargar: boolean;
}) {
  return (
    <div className="rounded-card border border-dashed bg-card p-8 text-center">
      <p className="text-cuerpo font-semibold">
        Todavía no hay movimientos con cuenta asignada
      </p>
      <p className="mx-auto mt-2 max-w-prose text-nota text-muted-foreground">
        La tesorería suma los gastos y los pagos que ya traen una cuenta —
        cuando se cargue un archivo con esa columna, aparecen aquí.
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
