import { FormularioFechas } from "@/components/inventario/formulario-fechas";
import { Badge } from "@/components/ui/badge";
import { FilaDato } from "@/components/ui/fila-dato";
import { etiquetaCanal, etiquetaEstatus, varianteEstatus } from "@/lib/etiquetas";
import { formatoFecha, formatoMoneda, formatoNumero } from "@/lib/formato";
import type { UnidadDeVenta } from "@/lib/queries/lectura";

/** Lo que se dice donde la fuente no trae el dato. Nunca un guion suelto. */
const SIN_DATO = "no viene en la fuente actual";

/**
 * Una fecha, o la frase que explica su ausencia.
 *
 * `wireframe.md:1134-1137`: donde no hay dato va texto, no un símbolo. Un guion
 * en una columna de fechas se lee como cero, y aquí no hay ningún cero: hay una
 * fecha que nadie ha capturado todavía.
 */
function Fecha({ etiqueta, valor }: { etiqueta: string; valor: string | null }) {
  if (valor) return <FilaDato etiqueta={etiqueta} valor={formatoFecha(valor)} />;

  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-dato text-muted-foreground">{etiqueta}</dt>
      <dd className="text-right text-nota text-muted-foreground">{SIN_DATO}</dd>
    </div>
  );
}

/**
 * VENTA: a quién, por cuánto, por qué canal y en qué fechas.
 *
 * Las dos fechas aparecen **siempre**, tengan dato o no, y son el único punto
 * de la aplicación donde se escribe. El espacio ya estaba hecho antes de que
 * fueran editables: el día que lleguen datos por archivo, se llenan solas.
 */
export function BloqueVenta({
  unidad,
  puedeEditar,
  hoy,
}: {
  unidad: UnidadDeVenta;
  /**
   * Rol de organización que escribe. **No es la frontera**: esa es
   * `exigirRolQueEscribe()` dentro de las puertas de `lib/db/alcance.ts`.
   */
  puedeEditar: boolean;
  hoy: string;
}) {
  const canal = etiquetaCanal(unidad.canal);

  return (
    <div className="space-y-4">
      <dl className="divide-y divide-border/60">
        <div className="flex items-center justify-between py-1.5">
          <dt className="text-dato text-muted-foreground">Estatus</dt>
          <dd>
            <Badge
              texto={etiquetaEstatus(unidad.estatus)}
              variante={varianteEstatus(unidad.estatus)}
            />
          </dd>
        </div>

        <FilaDato etiqueta="Cliente" valor={unidad.cliente ?? "—"} />
        <FilaDato etiqueta="Canal" valor={canal ?? "—"} />
        <Fecha etiqueta="Fecha de venta" valor={unidad.fecha_venta} />
        <Fecha etiqueta="Fecha de escrituración" valor={unidad.fecha_escritura} />
        <FilaDato
          etiqueta="Precio de lista"
          valor={formatoMoneda(unidad.precio_lista)}
        />
        <FilaDato etiqueta="Precio/m²" valor={formatoNumero(unidad.precio_m2)} />
      </dl>

      {puedeEditar ? (
        <div className="rounded-card border bg-elevated p-3">
          <p className="mb-3 text-nota font-medium">Capturar fechas</p>
          {/*
            `key` por unidad. Los `<input type="date">` son no controlados
            —llevan `defaultValue`, que React aplica una sola vez al montar— y
            los campos ocultos con el id de la unidad sí llevan `value`, que se
            actualiza siempre. Si React llegara a reconciliar este formulario en
            su sitio al pasar de una unidad a otra, los campos visibles se
            quedarían con las fechas de la unidad anterior mientras los ocultos
            ya apuntarían a la nueva: guardar ahí escribiría las fechas
            equivocadas en la unidad equivocada, sin un solo error.

            Hoy no hay enlace de unidad a unidad que lo provoque. Lo habrá: las
            rutas interceptoras y la galería del task 017 están anotadas como
            siguientes pasos. El `key` cuesta una línea y desarma el caso.
          */}
          <FormularioFechas
            key={unidad.unidad_venta_id}
            proyectoId={unidad.proyecto_id}
            unidadVentaId={unidad.unidad_venta_id}
            fechaVenta={unidad.fecha_venta}
            fechaEscritura={unidad.fecha_escritura}
            estatus={unidad.estatus}
            hoy={hoy}
          />
        </div>
      ) : (
        <p className="text-nota text-muted-foreground">
          Tu rol en la organización es de solo lectura, así que las fechas no se
          capturan desde aquí.
        </p>
      )}
    </div>
  );
}
