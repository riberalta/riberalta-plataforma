import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { ETIQUETA_ESTADO_TARJETA, VARIANTE_ESTADO_TARJETA } from "@/components/carga/estado-tarjeta";
import { BotonDescartar } from "@/components/carga/boton-descartar";
import { estadoDeTarjeta, INFO_MODULOS_CARGA, puedeDescartarse } from "@/lib/carga";
import { formatoEntero, formatoFechaHora } from "@/lib/formato";
import type { CorridaConDocumento } from "@/lib/queries/ingesta";

/**
 * Las corridas recientes del proyecto, todas juntas — task 009 §9, task 022
 * B.3, enlazadas a su detalle desde la Fase D. Server Component sin
 * interactividad propia: es el registro de lo que ya pasó, no el lugar donde
 * se sigue en vivo una corrida activa —eso lo hace la tarjeta de su módulo,
 * con `useEstadoCorrida()`.
 */

const ETIQUETA_MODULO = new Map(INFO_MODULOS_CARGA.map((m) => [m.modulo, m.etiqueta]));

export function TablaCorridasRecientes({
  proyectoId,
  corridas,
  puedeOperar,
}: {
  proyectoId: string;
  corridas: readonly CorridaConDocumento[];
  /** Task 026: solo quien opera ve "Descartar". La acción lo vuelve a exigir. */
  puedeOperar: boolean;
}) {
  if (corridas.length === 0) {
    return (
      <p className="text-nota text-muted-foreground">
        Todavía no hay corridas en este proyecto.
      </p>
    );
  }

  return (
    <Tabla>
      <EncabezadoTabla>
        <tr>
          <Th>Módulo</Th>
          <Th>Archivo</Th>
          <Th>Estado</Th>
          <Th className="text-right">Renglones</Th>
          <Th>Iniciada</Th>
          <Th>Terminada</Th>
          {puedeOperar && <Th className="sr-only">Acciones</Th>}
        </tr>
      </EncabezadoTabla>
      <CuerpoTabla>
        {corridas.map((corrida) => {
          const estado = estadoDeTarjeta(corrida);
          return (
            <tr key={corrida.id}>
              <Td>{corrida.modo === "documento" ? "Documento leído" : corrida.modulo ? (ETIQUETA_MODULO.get(corrida.modulo) ?? corrida.modulo) : "—"}</Td>
              <Td className="max-w-[16rem] truncate" title={corrida.nombreArchivo}>
                <Link
                  href={`/proyectos/${proyectoId}/carga/${corrida.id}`}
                  className="text-primary underline underline-offset-2 hover:no-underline"
                >
                  {corrida.nombreArchivo}
                </Link>
              </Td>
              <Td>
                <Badge
                  texto={ETIQUETA_ESTADO_TARJETA[estado]}
                  variante={VARIANTE_ESTADO_TARJETA[estado]}
                />
              </Td>
              <Td className="text-right">
                {corrida.renglonesLeidos === 0
                  ? "—"
                  : `${formatoEntero(corrida.renglonesOk)} / ${formatoEntero(corrida.renglonesLeidos)}`}
              </Td>
              <Td>{formatoFechaHora(corrida.iniciadaEn)}</Td>
              <Td>{formatoFechaHora(corrida.terminadaEn)}</Td>
              {puedeOperar && (
                <Td className="text-right">
                  {puedeDescartarse(corrida) && (
                    <BotonDescartar
                      proyectoId={proyectoId}
                      corridaId={corrida.id}
                      nombreArchivo={corrida.nombreArchivo}
                      compacto
                    />
                  )}
                </Td>
              )}
            </tr>
          );
        })}
      </CuerpoTabla>
    </Tabla>
  );
}
