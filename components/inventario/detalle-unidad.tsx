import Link from "next/link";
import { BloqueCobranza } from "@/components/inventario/bloque-cobranza";
import { BloqueExpediente } from "@/components/inventario/bloque-expediente";
import { BloqueComposicion } from "@/components/inventario/bloque-composicion";
import { BloqueEstadoCuenta } from "@/components/inventario/bloque-estado-cuenta";
import { BloqueTrazabilidad } from "@/components/inventario/bloque-trazabilidad";
import { BloqueVenta } from "@/components/inventario/bloque-venta";
import { SinVenta } from "@/components/inventario/estados-vacios";
import { formatoEntero } from "@/lib/formato";
import type { ArchivoDelExpediente } from "@/lib/queries/expediente";
import type {
  ComponenteDeUnidad,
  MesDeCobranza,
  PagoRastreado,
  RenglonDeEstadoDeCuenta,
  UnidadDeVenta,
} from "@/lib/queries/lectura";

/**
 * El detalle de una unidad de venta: **una pila de bloques independientes**.
 *
 * Cada bloque recibe sus datos por props y no sabe de sus vecinos. No es
 * preferencia de estilo, y el 10-ago-2026 se cobró: el task 017 entró como el
 * bloque `EXPEDIENTE` y **fue insertar un componente en una lista**, sin
 * reacomodar nada. La previsión del task 005 funcionó tal cual estaba escrita.
 *
 * El orden es el del wireframe y no es casual: primero qué es, luego a quién se
 * vendió, luego cuánto se ha cobrado, y al final de dónde salió cada peso. Es
 * el recorrido de la demo.
 */

function Bloque({
  titulo,
  id,
  children,
}: {
  titulo: string;
  /** Ancla opcional: `/cobranza` enlaza "Contrato: Sí" a `#expediente` (task 057). */
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <h2 className="mb-3 text-micro font-semibold uppercase tracking-[.08em] text-primary">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

export function DetalleUnidad({
  unidad,
  componentes,
  meses,
  pagos,
  estadoDeCuenta,
  expediente,
  puedeEditar,
  hoy,
  hrefInventario,
  hrefFachada,
}: {
  unidad: UnidadDeVenta;
  componentes: readonly ComponenteDeUnidad[];
  meses: readonly MesDeCobranza[];
  pagos: readonly PagoRastreado[];
  estadoDeCuenta: readonly RenglonDeEstadoDeCuenta[];
  expediente: ArchivoDelExpediente[];
  puedeEditar: boolean;
  hoy: string;
  hrefInventario: string;
  /** Task 066 Fase 7: `/fachada?unidad=…` si el proyecto tiene fachada y la unidad lugar en ella; `null` si no. */
  hrefFachada?: string | null;
}) {
  // Una unidad disponible no tiene venta que mostrar, y eso es lo normal, no un
  // hueco. El bloque VENTA sí se renderiza —lleva el precio de lista y las
  // fechas capturables— pero la cobranza se sustituye por la frase.
  //
  // La tercera condición no es redundante: una unidad marcada `disponible` que
  // aun así tenga pagos aplicados es un dato contradictorio, y esconder su
  // cobranza detrás de "sin venta registrada" ocultaría dinero cobrado. Si hay
  // un peso, la tabla se pinta y que la contradicción se vea.
  const sinVenta =
    unidad.estatus === "disponible" &&
    unidad.cliente == null &&
    unidad.cobrado === 0;

  return (
    <div className="space-y-4">
      <div>
        <Link
          href={hrefInventario}
          className="text-nota text-muted-foreground hover:text-foreground"
        >
          ← Inventario
        </Link>
        {hrefFachada && (
          <>
            <span aria-hidden className="mx-2 text-muted-foreground">·</span>
            <Link
              href={hrefFachada}
              className="text-nota font-medium text-primary hover:underline"
            >
              Ver en la fachada
            </Link>
          </>
        )}

        <h1 className="mt-1 text-seccion font-semibold">{unidad.etiqueta}</h1>

        <p className="text-nota text-muted-foreground">
          Unidad de venta
          {unidad.unidades_fisicas > 1 && (
            <>
              {" "}
              · <span aria-hidden>⧉</span>{" "}
              {formatoEntero(unidad.unidades_fisicas)} unidades físicas
            </>
          )}
        </p>
      </div>

      <Bloque titulo="Composición">
        <BloqueComposicion componentes={componentes} />
      </Bloque>

      {/*
        El expediente va entre COMPOSICIÓN y VENTA, que es exactamente donde el
        §5 del task 017 dijo que iría cuando todavía no existía. Primero qué es
        la unidad, luego cómo se ve, luego a quién se vendió.
      */}
      <Bloque titulo="Expediente" id="expediente">
        <BloqueExpediente
          proyectoId={unidad.proyecto_id}
          unidadVentaId={unidad.unidad_venta_id}
          archivos={expediente}
          puedeEditar={puedeEditar}
        />
      </Bloque>

      <Bloque titulo="Venta">
        <BloqueVenta unidad={unidad} puedeEditar={puedeEditar} hoy={hoy} />
      </Bloque>

      <Bloque titulo="Cobranza">
        {sinVenta ? (
          <SinVenta />
        ) : (
          <BloqueCobranza unidad={unidad} meses={meses} />
        )}
      </Bloque>

      {/*
        Task 057: el pactado del contrato con lo cobrado aplicado encima (FIFO,
        calculado en la vista). Va después de COBRANZA —primero cuánto entró,
        luego contra qué se aplica— y se omite cuando no hay venta, igual que
        la cobranza: una unidad disponible no tiene contrato que mostrar.
      */}
      {!sinVenta && (
        <Bloque titulo="Estado de cuenta">
          <BloqueEstadoCuenta renglones={estadoDeCuenta} />
        </Bloque>
      )}

      <Bloque titulo="De dónde salió cada pago">
        <BloqueTrazabilidad pagos={pagos} />
      </Bloque>
    </div>
  );
}
