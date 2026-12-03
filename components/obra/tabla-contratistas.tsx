import Link from "next/link";
import {
  CuerpoTabla,
  EncabezadoTabla,
  PieTabla,
  Tabla,
  Td,
  Th,
} from "@/components/ui/tabla";
import {
  formatoEntero,
  formatoFecha,
  formatoMoneda,
  formatoPorcentaje,
} from "@/lib/formato";
import { esSocioYProveedor, reconciliacionCierra, type Reconciliacion } from "@/lib/obra";
import type { RenglonDeProveedor } from "@/lib/queries/obra";

/**
 * El catálogo de contratistas — task 020, Capa 1.
 *
 * ---------------------------------------------------------------------------
 * 🚨 El pie de reconciliación es OBLIGATORIO, no decorativo
 * ---------------------------------------------------------------------------
 * 22 gastos por **$23,804,956.49 —el 9.4% del total— no tienen beneficiario**.
 * La suma de esta tabla **nunca** va a dar $254,076,484.16, y eso es correcto:
 * es un hecho del dato, no un error del código.
 *
 * Lo que no es correcto es callarlo. Un descuadre que pasa sin dejar rastro es
 * justo el que nadie descubre hasta que el cliente lo señala, y con un riesgo de
 * proyecto que es de confianza y no técnico, **que la aplicación señale su
 * propia inconsistencia es la demo**. Misma forma que el pie del pago sin unidad
 * en la pantalla de cobranza.
 *
 * Las tres cifras del pie **no se suman aquí**: viajan en cada renglón de
 * `v_proveedores` como funciones de ventana particionadas por proyecto. La regla
 * 2 del proyecto no admite que un componente sume 108 renglones.
 *
 * ---------------------------------------------------------------------------
 * Por qué el renglón sin beneficiario va DENTRO del cuerpo
 * ---------------------------------------------------------------------------
 * Porque **es dinero que salió**. Sacarlo de la tabla y dejarlo solo en el pie
 * sería volver a esconderlo, un poco más abajo. Es la misma decisión que tomó la
 * tabla de meses de cobranza con los pagos sin unidad.
 */
export function TablaContratistas({
  proveedores,
  reconciliacion,
  movimientosSinBeneficiario,
  hrefBase,
}: {
  proveedores: readonly RenglonDeProveedor[];
  reconciliacion: Reconciliacion;
  movimientosSinBeneficiario: number;
  /** `/proyectos/<id>/obra`, para la ficha de cada contratista. */
  hrefBase: string;
}) {
  const cierra = reconciliacionCierra(reconciliacion);

  return (
    <Tabla className="min-w-[860px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Contratista</Th>
          <Th className="text-right">Movimientos</Th>
          <Th className="text-right">Partidas</Th>
          <Th>Primer pago</Th>
          <Th>Último pago</Th>
          <Th className="text-right">Pagado</Th>
          <Th className="text-right">% del total</Th>
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {proveedores.map((p) => (
          <tr key={p.tercero_id ?? "sin"} className="whitespace-nowrap">
            <Td className="font-medium">
              <Link
                href={`${hrefBase}/${p.tercero_id}`}
                className="text-foreground underline-offset-2 hover:underline"
              >
                {p.beneficiario}
              </Link>
              {/*
                🚨 El señalamiento de socio-y-proveedor.

                No fusiona ni esconde: los terceros duplicados del §14 —"Jorge
                Arozarena Meldahl" cobró $30,300,000.00 de Obra y existe otra vez
                como "Jorge Manuel Arozarena Meldahl"— son otro task, porque
                fusionarlos toca capital, cobranza y gastos a la vez.

                Pero ésta es la pantalla donde por fin se ven, y por eso se
                marcan. Esconder el duplicado sería perder el hallazgo.
              */}
              {esSocioYProveedor(p) && (
                <span className="ml-2 text-micro font-normal text-muted-foreground">
                  también socio
                </span>
              )}
            </Td>
            <Td className="num text-right">{formatoEntero(p.movimientos)}</Td>
            <Td className="num text-right">{formatoEntero(p.partidas)}</Td>
            <Td className="num">{formatoFecha(p.primer_pago)}</Td>
            <Td className="num">{formatoFecha(p.ultimo_pago)}</Td>
            <Td className="num text-right font-medium">
              {formatoMoneda(p.pagado)}
            </Td>
            <Td className="num text-right">
              {formatoPorcentaje(p.pct_del_total)}
            </Td>
          </tr>
        ))}

        {/*
          El bucket, dentro del cuerpo. Ver el encabezado.

          `> 0` y no `>= 0`: en un proyecto totalmente atribuido el renglón no
          aparece, porque afirmar "sin beneficiario: $0.00" en una tabla de
          contratistas sugiere que existe un contratista llamado así. El pie sí
          lo sigue diciendo, que es donde la afirmación tiene sentido.
        */}
        {movimientosSinBeneficiario > 0 && (
          <tr className="whitespace-nowrap bg-warning/6">
            <Td className="font-medium">
              Gastos sin beneficiario
              <span className="ml-2 text-micro font-normal text-muted-foreground">
                pendientes de identificar
              </span>
            </Td>
            <Td className="num text-right">
              {formatoEntero(movimientosSinBeneficiario)}
            </Td>
            <Td className="num text-right">—</Td>
            <Td className="num">—</Td>
            <Td className="num">—</Td>
            <Td className="num text-right font-medium text-warning">
              {formatoMoneda(reconciliacion.sin_beneficiario)}
            </Td>
            <Td className="num text-right">—</Td>
          </tr>
        )}
      </CuerpoTabla>

      <PieTabla>
        <tr>
          <Td colSpan={7} className="whitespace-normal font-normal">
            {/*
              La cuenta escrita con palabras y no solo con números: quien compare
              esta pantalla contra Egresos necesita la frase, no la resta.
            */}
            <span className="text-nota">
              Egresos del proyecto{" "}
              <span className="num font-semibold">
                {formatoMoneda(reconciliacion.egresos)}
              </span>{" "}
              = atribuidos a {formatoEntero(proveedores.length)} proveedores{" "}
              <span className="num font-semibold">
                {formatoMoneda(reconciliacion.atribuido)}
              </span>{" "}
              + sin beneficiario{" "}
              <span className="num font-semibold text-warning">
                {formatoMoneda(reconciliacion.sin_beneficiario)}
              </span>
              {movimientosSinBeneficiario > 0 && (
                <>
                  {" "}
                  en {formatoEntero(movimientosSinBeneficiario)} movimientos
                </>
              )}
              .
            </span>

            {/*
              🚨 Si algún día NO cierra, se dice en voz alta.

              Las tres cifras salen de la misma agregación sobre la misma tabla
              en la misma consulta, así que no cerrar significa que la vista
              cambió de forma. Pintar tres números que no suman y confiar en que
              alguien los sume de cabeza es exactamente la clase de silencio que
              esta pantalla existe para no tener.
            */}
            {!cierra && (
              <span className="mt-1 block text-nota font-semibold text-destructive">
                Estas tres cifras no cuadran, y salen de la misma consulta. Es un
                defecto de la vista, no del dato: repórtalo antes de usar este
                número.
              </span>
            )}
          </Td>
        </tr>
      </PieTabla>
    </Tabla>
  );
}
