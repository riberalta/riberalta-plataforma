import { EnlaceDocumento } from "@/components/documentos/enlace-documento";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { ETIQUETA_LIGA } from "@/lib/documentos";
import { GUION, formatoFechaHora } from "@/lib/formato";
import type { DocumentoDeProyecto } from "@/lib/queries/documentos";
import type { LicenciaConAlerta } from "@/lib/queries/lectura";
import type { ContratoDeObra } from "@/lib/queries/obra";

/**
 * "Documentos recientes" de la zona de carga — task 060 §3.4: lo que acaba
 * de entrar (tipo, a qué se ligó, cuándo), para confirmar que entró.
 *
 * Los contratos de venta no aparecen: van al expediente de su unidad, no son
 * documentos de proyecto. "Ligado a" se resuelve aquí, en el servidor, con
 * los arreglos que la página ya trajo; sin una consulta más.
 */

function nombreDeLiga(
  documento: DocumentoDeProyecto,
  licenciasPorId: ReadonlyMap<string, LicenciaConAlerta>,
  contratosPorId: ReadonlyMap<string, ContratoDeObra>,
): string {
  if (documento.liga === "licencia") {
    return licenciasPorId.get(documento.liga_id)?.nombre ?? GUION;
  }
  const contrato = contratosPorId.get(documento.liga_id);
  return contrato ? `${contrato.contratista} · ${contrato.partida}` : GUION;
}

export function TablaDocumentos({
  proyectoId,
  documentos,
  licencias,
  contratos,
}: {
  proyectoId: string;
  documentos: readonly DocumentoDeProyecto[];
  licencias: readonly LicenciaConAlerta[];
  contratos: readonly ContratoDeObra[];
}) {
  if (documentos.length === 0) {
    return (
      <p className="text-nota text-muted-foreground">
        Todavía no hay documentos de proyecto. Los contratos de venta se ven en
        el expediente de cada unidad.
      </p>
    );
  }

  const licenciasPorId = new Map(licencias.map((l) => [l.licencia_id, l] as const));
  const contratosPorId = new Map(contratos.map((c) => [c.contrato_id, c] as const));

  return (
    <Tabla>
      <EncabezadoTabla>
        <tr>
          <Th>Documento</Th>
          <Th>Tipo</Th>
          <Th>Ligado a</Th>
          <Th>Subido</Th>
          <Th>
            <span className="sr-only">Acciones</span>
          </Th>
        </tr>
      </EncabezadoTabla>
      <CuerpoTabla>
        {documentos.map((d) => (
          <tr key={d.id}>
            <Td className="max-w-[320px] truncate" title={d.nombre_archivo}>
              {d.nombre_archivo}
            </Td>
            <Td>{ETIQUETA_LIGA[d.liga]}</Td>
            <Td>{nombreDeLiga(d, licenciasPorId, contratosPorId)}</Td>
            <Td className="whitespace-nowrap">{formatoFechaHora(d.subido_en)}</Td>
            <Td>
              <EnlaceDocumento proyectoId={proyectoId} documentoId={d.id} nombre={d.nombre_archivo} />
            </Td>
          </tr>
        ))}
      </CuerpoTabla>
    </Tabla>
  );
}
