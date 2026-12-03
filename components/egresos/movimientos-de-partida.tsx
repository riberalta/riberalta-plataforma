import Link from "next/link";
import { formatoFecha, formatoMoneda, GUION } from "@/lib/formato";
import type { MovimientoDeGasto } from "@/lib/queries/lectura";

/**
 * Los movimientos de una partida abierta.
 *
 * Va dentro de un `<tr>` que abarca las columnas de la tabla, no en una tabla
 * aparte: son el detalle de ese renglón y tienen que leerse como tal.
 *
 * `obra` trae 149 movimientos y no caben en pantalla, así que **el scroll vive
 * dentro del bloque** y no arrastra la tabla de partidas: quien abre una partida
 * grande no pierde de vista las otras diez.
 */
export function MovimientosDePartida({
  movimientos,
  hrefTrazabilidad,
  esSinClasificar,
}: {
  movimientos: readonly MovimientoDeGasto[];
  /** Ruta de la página de trazabilidad, para el botón de cada movimiento. */
  hrefTrazabilidad: string;
  esSinClasificar: boolean;
}) {
  if (movimientos.length === 0) {
    return (
      <p className="p-3 text-nota text-muted-foreground">
        Esta partida no tiene movimientos. Si tiene presupuesto asignado, el cero
        de la columna erogado es información: no se ha gastado nada contra ella.
      </p>
    );
  }

  return (
    <div className="space-y-2 p-3">
      {esSinClasificar && (
        <p className="rounded-card border border-dashed p-3 text-nota text-muted-foreground">
          Estos movimientos llegaron <strong className="font-medium">sin
          partida asignada en el origen</strong>. No es un error de la migración:
          es dinero real que nadie categorizó. Se resuelve trazando cada uno
          hasta su hoja y su renglón y reclasificándolo{" "}
          <strong className="font-medium">en el archivo</strong>, no aquí: la
          aplicación no reescribe lo que el cliente capturó.
        </p>
      )}

      <div className="max-h-96 overflow-y-auto">
        <ol className="divide-y divide-border/60">
          {movimientos.map((movimiento) => (
            <li
              key={movimiento.gasto_id}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1.5"
            >
              <span className="num w-24 text-dato">
                {formatoFecha(movimiento.fecha)}
              </span>

              <span className="min-w-40 flex-1 text-dato">
                {movimiento.concepto}
              </span>

              <span
                className={
                  movimiento.beneficiario
                    ? "w-48 text-dato"
                    : "w-48 text-dato text-muted-foreground"
                }
              >
                {movimiento.beneficiario ?? GUION}
              </span>

              <span className="num w-32 text-right text-dato font-medium">
                {formatoMoneda(movimiento.monto)}
              </span>

              {/*
                El botón nace aquí aunque la trazabilidad sea otra página: es
                parte de la promesa de esta pantalla —del renglón al archivo— y
                omitirlo escondería que el recorrido existe.
              */}
              <Link
                href={`${hrefTrazabilidad}?gasto=${movimiento.gasto_id}`}
                className="rounded-[6px] border border-primary/35 bg-primary/10 px-2 py-0.5 text-micro font-medium text-primary transition-colors hover:bg-primary/18"
              >
                trazar
              </Link>
            </li>
          ))}
        </ol>
      </div>

      <p className="text-nota text-muted-foreground">
        {movimientos.length} movimientos. Cada uno se rastrea hasta el archivo,
        la hoja y el renglón del que salió.
      </p>
    </div>
  );
}
