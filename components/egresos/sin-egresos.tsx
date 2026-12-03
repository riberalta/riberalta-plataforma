import Link from "next/link";

/**
 * El proyecto no tiene ni un gasto cargado.
 *
 * Distinto de "gastó cero": sin ingesta no hay egresos que mostrar, y cuatro
 * ceros alineados se leerían como un proyecto que no ha gastado nada, que en un
 * desarrollo inmobiliario es una afirmación absurda y peligrosa.
 */
export function SinEgresos({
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
        Sin egresos no hay costo, ni utilidad, ni margen: el P&amp;L de este
        proyecto se queda a la mitad. Es el archivo que más peso tiene después de
        la lista de precios.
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
