import { Badge, type VarianteBadge } from "@/components/ui/badge";
import {
  CuerpoTabla,
  EncabezadoTabla,
  Tabla,
  Td,
  Th,
} from "@/components/ui/tabla";
import { formatoFecha, formatoMoneda } from "@/lib/formato";
import type { RenglonDeEstadoDeCuenta } from "@/lib/queries/lectura";

/**
 * ESTADO DE CUENTA: el calendario pactado por contrato con lo cobrado aplicado
 * encima (task 057, fase A).
 *
 * La aplicación es FIFO y la hace la vista `lectura.v_estado_cuenta_unidad`:
 * cada renglón llega ya con `cubierto`, `pendiente` y `estado`. Aquí no se suma
 * un peso —ni "debía a hoy" ni "pactado total"—; lo único que este componente
 * calcula son **conteos** de renglones, que sí están permitidos. Si algún día
 * hace falta un total, es una columna nueva en la vista, no un `reduce`.
 */

const ETIQUETA_CONCEPTO: Readonly<Record<string, string>> = {
  apartado: "Apartado",
  anticipo: "Anticipo",
  mensualidad: "Mensualidad",
  finiquito: "Finiquito",
  escrituracion: "Escrituración",
  otro: "Otro",
  saldo_inicial: "Saldo inicial (ya pagado al corte)",
};

function etiquetaConcepto(concepto: string): string {
  return ETIQUETA_CONCEPTO[concepto] ?? concepto;
}

function chipDeEstado(
  renglon: RenglonDeEstadoDeCuenta,
): { texto: string; variante: VarianteBadge } {
  if (renglon.estado === "cubierto") return { texto: "Cubierto", variante: "vigente" };
  // Lo vencido manda sobre lo parcial: un pago con fecha pasada cubierto a
  // medias sigue siendo un atraso, que es lo que el cliente quiere ver en rojo.
  if (renglon.vencido) return { texto: "Vencido", variante: "vencida" };
  if (renglon.estado === "parcial") return { texto: "Parcial", variante: "apartada" };
  return { texto: "Por vencer", variante: "disponible" };
}

function esVencidoPendiente(renglon: RenglonDeEstadoDeCuenta): boolean {
  return renglon.vencido && renglon.estado !== "cubierto";
}

export function BloqueEstadoCuenta({
  renglones,
}: {
  renglones: readonly RenglonDeEstadoDeCuenta[];
}) {
  if (renglones.length === 0) {
    return (
      <p className="rounded-card border border-dashed p-3 text-nota text-muted-foreground">
        El calendario pactado por contrato todavía no está cargado para esta
        unidad.
      </p>
    );
  }

  const cubiertos = renglones.filter((r) => r.estado === "cubierto").length;
  const vencidosPendientes = renglones.filter(esVencidoPendiente).length;

  return (
    <div className="space-y-3">
      <p className="text-nota text-muted-foreground">
        <span className="num">{cubiertos}</span> de{" "}
        <span className="num">{renglones.length}</span> pagos cubiertos ·{" "}
        <span className={`num ${vencidosPendientes > 0 ? "text-destructive" : ""}`}>
          {vencidosPendientes}
        </span>{" "}
        {vencidosPendientes === 1 ? "vencido pendiente" : "vencidos pendientes"}
      </p>

      <Tabla className="min-w-[520px]">
        <EncabezadoTabla>
          <tr className="border-b">
            <Th className="text-right">#</Th>
            <Th>Concepto</Th>
            <Th>Fecha</Th>
            <Th className="text-right">Pactado</Th>
            <Th className="text-right">Cubierto</Th>
            <Th className="text-right">Pendiente</Th>
            <Th>Estado</Th>
          </tr>
        </EncabezadoTabla>

        <CuerpoTabla>
          {renglones.map((renglon) => {
            const chip = chipDeEstado(renglon);
            return (
              <tr key={renglon.plan_pago_id}>
                <Td className="num text-right text-muted-foreground">
                  {renglon.numero_pago ?? "—"}
                </Td>
                <Td>{etiquetaConcepto(renglon.concepto)}</Td>
                <Td className="num">{formatoFecha(renglon.fecha_programada)}</Td>
                <Td className="num text-right">{formatoMoneda(renglon.monto)}</Td>
                <Td className="num text-right">{formatoMoneda(renglon.cubierto)}</Td>
                <Td className="num text-right">{formatoMoneda(renglon.pendiente)}</Td>
                <Td>
                  <Badge texto={chip.texto} variante={chip.variante} />
                </Td>
              </tr>
            );
          })}
        </CuerpoTabla>
      </Tabla>

      <p className="text-nota text-muted-foreground">
        Lo cobrado se aplica a los pagos pactados en orden de fecha, como bolsa:
        el primer pago se cubre primero. No se liga cada cobro con un renglón.
      </p>
    </div>
  );
}
