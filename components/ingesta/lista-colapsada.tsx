import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { formatoEntero, formatoFecha, formatoMoneda } from "@/lib/formato";
import type { RenglonIngesta } from "@/lib/queries/ingesta";

/** El monto de la propuesta, si el campo existe — los dos destinos lo llaman `monto`. */
function montoDe(renglon: RenglonIngesta): number | null {
  const monto = renglon.propuesta?.monto;
  const n = typeof monto === "string" ? Number(monto) : null;
  return n !== null && Number.isFinite(n) ? n : null;
}

function conceptoDe(renglon: RenglonIngesta): string {
  const concepto = renglon.propuesta?.concepto;
  return typeof concepto === "string" && concepto ? concepto : "—";
}

function fechaDe(renglon: RenglonIngesta): string | null {
  const fecha = renglon.propuesta?.fecha ?? renglon.propuesta?.fechaRecibido;
  return typeof fecha === "string" ? fecha : null;
}

/**
 * Los renglones que ya cuadran — `ListaColapsada`, task 010 §"lo que cuadra
 * viene colapsado y en solo lectura". Un `<details>` nativo: sin JavaScript
 * de por medio, el navegador ya sabe abrir y cerrar, con foco y teclado
 * correctos gratis.
 */
export function ListaColapsada({ renglones }: { renglones: readonly RenglonIngesta[] }) {
  if (renglones.length === 0) return null;

  return (
    <details className="rounded-card border bg-card shadow-[var(--shadow)]">
      <summary className="cursor-pointer select-none p-4 text-dato font-medium">
        {formatoEntero(renglones.length)} renglón(es) que ya cuadran — sin revisar uno por uno
      </summary>
      <div className="border-t p-2">
        <Tabla>
          <EncabezadoTabla>
            <tr>
              <Th>Hoja</Th>
              <Th className="text-right">Fila</Th>
              <Th>Concepto</Th>
              <Th>Fecha</Th>
              <Th className="text-right">Monto</Th>
            </tr>
          </EncabezadoTabla>
          <CuerpoTabla>
            {renglones.map((renglon) => (
              <tr key={renglon.id}>
                <Td>{renglon.hoja ?? "—"}</Td>
                <Td className="text-right tabular-nums">{renglon.fila ?? "—"}</Td>
                <Td>{conceptoDe(renglon)}</Td>
                <Td>{formatoFecha(fechaDe(renglon))}</Td>
                <Td className="text-right tabular-nums">{formatoMoneda(montoDe(renglon))}</Td>
              </tr>
            ))}
          </CuerpoTabla>
        </Tabla>
      </div>
    </details>
  );
}
