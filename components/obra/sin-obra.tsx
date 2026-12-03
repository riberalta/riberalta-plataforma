import Link from "next/link";

/**
 * El proyecto no tiene ni un gasto cargado.
 *
 * Distinto de "no se le ha pagado a nadie": sin ingesta no hay proveedores que
 * mostrar, y una tabla vacía con un pie de reconciliación en ceros afirmaría
 * que el proyecto no le ha pagado a nadie — que en un desarrollo inmobiliario
 * es absurdo y, sobre todo, indistinguible de "el archivo no se ha subido".
 *
 * Es la misma decisión que `SinEgresos`, y por la misma razón: el cero
 * inventado es peor que la ausencia declarada.
 */
export function SinObra({
  proyectoId,
  puedeCargar,
}: {
  proyectoId: string;
  puedeCargar: boolean;
}) {
  return (
    <div className="rounded-card border border-dashed bg-card p-8 text-center">
      <p className="text-cuerpo font-semibold">
        Todavía no hay gastos cargados
      </p>
      <p className="mx-auto mt-2 max-w-prose text-nota text-muted-foreground">
        El catálogo de contratistas se arma sobre los pagos ya registrados, así
        que sin egresos no hay a quién listar. No es que no se le haya pagado a
        nadie: es que el archivo todavía no entra.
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
