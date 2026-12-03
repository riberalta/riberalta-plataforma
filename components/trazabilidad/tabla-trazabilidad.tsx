import Link from "next/link";
import { BloqueOrigen } from "@/components/trazabilidad/bloque-origen";
import {
  CuerpoTabla,
  EncabezadoTabla,
  Tabla,
  Td,
  Th,
} from "@/components/ui/tabla";
import { GUION, formatoFecha, formatoMoneda } from "@/lib/formato";
import type { MovimientoTrazable } from "@/lib/queries/lectura";
import { enlaceDeVista, type FiltrosTrazabilidad } from "@/lib/trazabilidad";

/**
 * La tabla de movimientos, con el renglón abierto expandido — task 008.
 *
 * **Server component, sin una línea de JavaScript de cliente.** Qué renglón está
 * abierto vive en la URL (`?origen=<gasto_id>`), igual que la partida abierta de
 * egresos. Ver `leerOrigenAbierto()` en `lib/trazabilidad.ts` para por qué no son
 * `<details>` nativos, que es lo que el §9 del task había elegido.
 *
 * La liga de expandir arrastra los filtros y la página. Es el modo natural de
 * romper esta pantalla: expandir un renglón y aterrizar en los 455 movimientos
 * sin filtrar, sin que nada avise.
 */
export function TablaTrazabilidad({
  movimientos,
  filtros,
  pagina,
  abierto,
  ruta,
}: {
  movimientos: readonly MovimientoTrazable[];
  filtros: FiltrosTrazabilidad;
  pagina: number;
  abierto: string | null;
  /** La ruta de la página, para que las ligas no la adivinen. */
  ruta: string;
}) {
  return (
    <Tabla className="min-w-[880px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th className="w-8" aria-label="Expandir" />
          <Th>Fecha</Th>
          <Th>Concepto</Th>
          <Th>Partida</Th>
          <Th>Tercero</Th>
          <Th className="text-right">Monto</Th>
        </tr>
      </EncabezadoTabla>
      <CuerpoTabla>
        {movimientos.map((movimiento) => {
          const estaAbierto = abierto === movimiento.gasto_id;

          // Abrir uno cierra el otro. Volver a pulsar el abierto lo cierra: sin
          // esto, la única forma de cerrar sería borrar el parámetro a mano.
          const destino = `${ruta}${enlaceDeVista(filtros, {
            pagina,
            origen: estaAbierto ? null : movimiento.gasto_id,
          })}`;

          return [
            <tr key={movimiento.gasto_id} className="whitespace-nowrap">
              <Td className="pr-0">
                <Link
                  href={destino}
                  scroll={false}
                  aria-expanded={estaAbierto}
                  aria-label={
                    estaAbierto
                      ? `Cerrar el origen de ${movimiento.concepto}`
                      : `Ver de dónde salió ${movimiento.concepto}`
                  }
                  className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-elevated hover:text-primary"
                >
                  {/* Los mismos ▾ y ▸ del wireframe. */}
                  <span aria-hidden>{estaAbierto ? "▾" : "▸"}</span>
                </Link>
              </Td>
              <Td className="num">{formatoFecha(movimiento.fecha)}</Td>
              <Td className="font-medium">
                <Link
                  href={destino}
                  scroll={false}
                  className="hover:text-primary"
                >
                  {movimiento.concepto}
                </Link>
              </Td>
              <Td className="text-muted-foreground">{movimiento.partida}</Td>
              <Td className="text-muted-foreground">
                {movimiento.beneficiario ?? GUION}
              </Td>
              <Td className="num text-right">
                {formatoMoneda(movimiento.monto)}
              </Td>
            </tr>,

            estaAbierto ? (
              <tr key={`${movimiento.gasto_id}-origen`}>
                <Td colSpan={6} className="bg-elevated p-0">
                  <BloqueOrigen movimiento={movimiento} />
                </Td>
              </tr>
            ) : null,
          ];
        })}
      </CuerpoTabla>
    </Tabla>
  );
}
