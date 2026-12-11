import { SinTrazabilidad } from "@/components/inventario/estados-vacios";
import { etiquetaFormaPago } from "@/lib/etiquetas";
import { formatoFecha, formatoMoneda } from "@/lib/formato";
import type { PagoRastreado } from "@/lib/queries/lectura";

/**
 * DE DÓNDE SALIÓ CADA PAGO.
 *
 * Es la respuesta exacta a "¿de dónde sacaste ese número?": archivo, hoja y
 * renglón. El riesgo de este proyecto es de confianza, no técnico —la contadora
 * lleva años con su Excel—, y este bloque es el que lo desarma.
 *
 * **Sin guarda de rol.** Los dos roles del producto lo ven dentro de su
 * alcance; ese es el punto de la pantalla, no un descuido.
 */
export function BloqueTrazabilidad({ pagos }: { pagos: readonly PagoRastreado[] }) {
  if (pagos.length === 0) return <SinTrazabilidad />;

  // Contar renglones ya renderizados es presentación, no una métrica: no suma
  // dinero, no divide y no sale en ningún reporte. La regla 2 apunta a que
  // ninguna **cifra financiera** se compute aquí, y ninguna se computa: el
  // cobrado y el por cobrar de esta unidad vienen de `v_unidades`.
  const conArchivo = pagos.filter((pago) => pago.nombre_archivo).length;

  return (
    <div className="space-y-3">
      <ol className="divide-y divide-border/60">
        {pagos.map((pago) => (
          <li key={pago.pago_id} className="py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="num text-dato">{formatoFecha(pago.fecha)}</span>
              <span className="flex-1 text-dato">
                {pago.concepto}
                {pago.forma_pago && (
                  <span className="text-muted-foreground">
                    {" "}
                    · {etiquetaFormaPago(pago.forma_pago)}
                  </span>
                )}
              </span>
              <span className="num text-dato font-medium">
                {formatoMoneda(pago.monto)}
              </span>
            </div>

            {pago.nombre_archivo ? (
              <p className="mt-1 text-nota text-muted-foreground">
                <span className="font-mono">{pago.nombre_archivo}</span>
                {pago.hoja && <> · hoja &laquo;{pago.hoja}&raquo;</>}
                {pago.fila && <> · fila {pago.fila}</>}
                {pago.perfil_mapeo && (
                  <>
                    {" "}
                    · perfil {pago.perfil_mapeo}
                    {pago.perfil_version != null && <> v{pago.perfil_version}</>}
                  </>
                )}
              </p>
            ) : (
              <p className="mt-1 text-nota text-muted-foreground">
                Capturado con origen <span className="font-mono">{pago.origen}</span>
                , sin archivo de procedencia.
              </p>
            )}

            {/*
              La `business_key` es la llave de idempotencia de la ingesta: es lo
              que se pega en un ticket cuando el cliente discute un pago
              concreto, y por eso va en la pantalla y no escondida en la base.
            */}
            <p className="mt-0.5 font-mono text-micro text-muted-foreground">
              {pago.business_key}
            </p>
          </li>
        ))}
      </ol>

      <p className="text-nota text-muted-foreground">
        {conArchivo} de {pagos.length} pagos se rastrean hasta su archivo de
        origen.
      </p>
    </div>
  );
}
