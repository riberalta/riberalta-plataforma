import Link from "next/link";
import { EnlaceDocumento } from "@/components/documentos/enlace-documento";
import { Badge, type VarianteBadge } from "@/components/ui/badge";
import {
  CuerpoTabla,
  EncabezadoTabla,
  Tabla,
  Td,
  Th,
} from "@/components/ui/tabla";
import {
  GUION,
  formatoFecha,
  formatoMoneda,
  formatoPorcentaje,
} from "@/lib/formato";
import type { ContratoDeObra, EstatusContrato } from "@/lib/queries/obra";

/**
 * Contratado contra pagado, por contrato — task 020, Capa 2.
 *
 * ---------------------------------------------------------------------------
 * 🚨 Esta tabla NO se suma junto a la de presupuesto por partida
 * ---------------------------------------------------------------------------
 * `canonico.presupuesto` presupuesta **por partida**; un contrato compromete
 * **por contratista**. Si la partida Obra tiene $140M presupuestados y el
 * contrato de Orix son $77M, **no son $217M**: el contrato es un subconjunto de
 * la partida. Son dos presupuestos de distinta granularidad y ponerlos juntos
 * sin decir cuál contiene a cuál produce una cifra inventada.
 *
 * Por eso esta tabla vive en Obra y no dentro de Egresos, y por eso no tiene una
 * fila de totales que invite a compararla con aquélla.
 */

/**
 * El estatus, con su color.
 *
 * 🚨 **Sale del contrato, nunca de la fecha del último pago.** Medido el
 * 13-ago-2026: **0 de 107 proveedores** tienen un pago en los últimos 12 meses,
 * porque Ahuehuetes terminó. Con "activo = cobró hace poco", un contratista a
 * media obra que lleva dos meses sin cobrar saldría inactivo y uno que ya
 * finiquitó saldría activo — al revés de la realidad, en los dos casos.
 *
 * Ninguna variante es dorada: el dorado es jerarquía, nunca estado.
 */
const ESTATUS: Record<EstatusContrato, { texto: string; variante: VarianteBadge }> = {
  vigente: { texto: "Vigente", variante: "vendida" },
  terminado: { texto: "Terminado", variante: "disponible" },
  cancelado: { texto: "Cancelado", variante: "vencida" },
};

export function TablaContratos({
  contratos,
  hrefBase,
  proyectoId,
  muestraDocumento,
}: {
  contratos: readonly ContratoDeObra[];
  /** `/proyectos/<id>/obra`, para la ficha del contratista. */
  hrefBase: string;
  /**
   * Para las rutas del PDF (task 060). Opcional con fallback al proyecto de
   * la primera fila: todas pertenecen al mismo proyecto por construcción.
   */
  proyectoId?: string;
  /**
   * Task 060: la columna Documento solo para quien opera. Un `viewer` ve los
   * contratos pero no su PDF (la ruta también lo corta; esto evita ofrecer
   * un enlace que da 404).
   */
  muestraDocumento?: boolean;
}) {
  const idProyecto = proyectoId ?? contratos[0]?.proyecto_id;
  const conDocumento = muestraDocumento === true;

  return (
    <Tabla className="min-w-[1040px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Contratista</Th>
          <Th>Partida</Th>
          <Th>Estatus</Th>
          <Th>Fin pactado</Th>
          <Th className="text-right">Contratado</Th>
          <Th className="text-right">Pagado</Th>
          <Th className="text-right">Saldo</Th>
          <Th className="text-right">% ejercido</Th>
          {conDocumento && <Th>Documento</Th>}
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {contratos.map((c) => (
          <tr key={c.contrato_id} className="whitespace-nowrap">
            <Td className="font-medium">
              <Link
                href={`${hrefBase}/${c.tercero_id}`}
                className="text-foreground underline-offset-2 hover:underline"
              >
                {c.contratista}
              </Link>
              {c.codigo && (
                <span className="ml-2 text-micro font-normal text-muted-foreground">
                  {c.codigo}
                </span>
              )}
            </Td>
            <Td>{c.partida}</Td>
            <Td>
              <Badge
                texto={ESTATUS[c.estatus].texto}
                variante={ESTATUS[c.estatus].variante}
              />
            </Td>
            <Td className="num">{formatoFecha(c.fecha_fin_pactada)}</Td>
            <Td className="num text-right">{formatoMoneda(c.contratado)}</Td>
            {/*
              `pagado` llega en 0 y no en null cuando el contrato no tiene pagos
              asignados, por decisión de la 024. Se pinta el cero: un contrato
              firmado sin ejercer es la afirmación más importante que esta tabla
              puede hacer, y un guion lo escondería entre los que sí faltan.
            */}
            <Td className="num text-right">{formatoMoneda(c.pagado)}</Td>
            <Td className="num text-right font-medium">
              {formatoMoneda(c.saldo)}
            </Td>
            <Td className="num text-right">
              {formatoPorcentaje(c.pct_ejercido)}
            </Td>
            {conDocumento && (
            <Td>
              {c.documento_id && idProyecto ? (
                <EnlaceDocumento
                  proyectoId={idProyecto}
                  documentoId={c.documento_id}
                  nombre={c.documento_nombre ?? c.contratista}
                />
              ) : (
                <span
                  className="text-muted-foreground"
                  title="Súbelo desde Carga › Documentos"
                >
                  {GUION}
                </span>
              )}
            </Td>
            )}
          </tr>
        ))}
      </CuerpoTabla>
    </Tabla>
  );
}
