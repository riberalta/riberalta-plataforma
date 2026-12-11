import {
  formatoEntero,
  formatoMetros,
  formatoMoneda,
  formatoPorcentaje,
} from "@/lib/formato";
import type { InventarioProyecto } from "@/lib/queries/lectura";

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div>
      <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
        {etiqueta}
      </p>
      <p className="num text-cuerpo font-semibold">{valor}</p>
    </div>
  );
}

/**
 * La banda de totales del inventario.
 *
 * **Los ocho números salen de una sola fila de `lectura.v_inventario`** y este
 * componente no suma ninguno. Que "26 vendidas" agrupe `vendida`, `escriturada`
 * y `finiquitada` es decisión de la vista (`009:67`), no de la pantalla, y por
 * eso los tres estatus comparten color en la tabla: si aquí se cuentan juntos,
 * abajo no pueden verse como tres cosas distintas.
 *
 * `0 apartadas` **sí se muestra**, en `muted-foreground`. Es un dato cierto e
 * informativo, y esconderlo haría que la banda cambiara de forma según el
 * proyecto. La regla del cero vacío apunta a los ceros engañosos —"$0.00 de
 * valor" junto a un proyecto sin cargar—, y este no lo es.
 */
export function BandaTotales({
  inventario,
}: {
  inventario: InventarioProyecto;
}) {
  return (
    <div className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
        <Dato
          etiqueta="Unidades"
          valor={formatoEntero(inventario.unidades_venta)}
        />
        <Dato etiqueta="Vendidas" valor={formatoEntero(inventario.vendidas)} />

        <div>
          <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
            Apartadas
          </p>
          <p
            className={
              inventario.apartadas === 0
                ? "num text-cuerpo font-semibold text-muted-foreground"
                : "num text-cuerpo font-semibold"
            }
          >
            {formatoEntero(inventario.apartadas)}
          </p>
        </div>

        <Dato
          etiqueta="Disponibles"
          valor={formatoEntero(inventario.disponibles)}
        />
        <Dato
          etiqueta="% vendido"
          valor={formatoPorcentaje(inventario.pct_vendido)}
        />
        <Dato
          etiqueta="Superficie"
          valor={formatoMetros(inventario.m2_totales)}
        />
        <Dato
          etiqueta="Precio/m² ponderado"
          valor={formatoMoneda(inventario.precio_m2_ponderado)}
        />
      </div>

      {inventario.aportadas > 0 && (
        <p className="mt-3 border-t pt-3 text-nota text-muted-foreground">
          {formatoEntero(inventario.aportadas)}{" "}
          {inventario.aportadas === 1 ? "unidad aportada" : "unidades aportadas"}{" "}
          (permuta): no cuentan como disponibles, apartadas ni vendidas. Las que
          tienen un pago complementario pactado sí aparecen en la cobranza.
        </p>
      )}

      {inventario.unidades_fisicas !== inventario.unidades_venta && (
        <p className="mt-3 border-t pt-3 text-nota text-muted-foreground">
          {formatoEntero(inventario.unidades_venta)} unidades de venta cubren{" "}
          {formatoEntero(inventario.unidades_fisicas)} unidades físicas: hay
          contratos que cubren más de un departamento. Se marcan con{" "}
          <span aria-hidden>⧉</span> en la tabla y no se aplanan.
        </p>
      )}
    </div>
  );
}
