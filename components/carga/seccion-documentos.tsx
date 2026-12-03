import { TablaDocumentos } from "@/components/carga/tabla-documentos";
import { TarjetaContratoObra } from "@/components/carga/tarjeta-contrato-obra";
import { TarjetaLicencia } from "@/components/carga/tarjeta-licencia";
import type { DocumentoDeProyecto } from "@/lib/queries/documentos";
import type { LicenciaConAlerta } from "@/lib/queries/lectura";
import type { ContratoDeObra } from "@/lib/queries/obra";
import type { UsuarioDeOrganizacion } from "@/lib/queries/tenancy";

/**
 * El segundo riel de la zona de carga — task 060 §3.1. "Archivos de datos"
 * pasa por la ingesta (Excel → corrida → promover); aquí un PDF solo se sube
 * y se liga: nada se extrae del archivo. Son dos secciones en la misma
 * pantalla para no mezclar una corrida con un contrato.
 *
 * Task 063: sin la tarjeta de contrato de venta. Ese contrato entra por
 * "Subir documento" (lee y aplica) o por el expediente de la unidad en
 * Inventario (solo adjunta). Contrato de obra se queda: es el único lugar
 * para ligar un PDF a un contrato ya capturado sin cambiar cifras.
 */
export function SeccionDocumentos({
  proyectoId,
  licencias,
  contratos,
  usuarios,
  documentos,
  puedeOperar,
}: {
  proyectoId: string;
  licencias: readonly LicenciaConAlerta[];
  contratos: readonly ContratoDeObra[];
  usuarios: readonly UsuarioDeOrganizacion[];
  documentos: readonly DocumentoDeProyecto[];
  puedeOperar: boolean;
}) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-titulo font-semibold">Documentos</h2>
        <p className="text-nota text-muted-foreground">
          PDF de licencias y de contratos de obra ya capturados. Se guardan y se
          ligan; no se lee ninguna cifra del archivo.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <TarjetaLicencia
          proyectoId={proyectoId}
          licencias={licencias}
          usuarios={usuarios}
          puedeOperar={puedeOperar}
        />
        <TarjetaContratoObra proyectoId={proyectoId} contratos={contratos} puedeOperar={puedeOperar} />
      </div>

      <div className="space-y-2">
        <h3 className="text-titulo font-semibold">Documentos recientes</h3>
        {puedeOperar ? (
          <TablaDocumentos
          proyectoId={proyectoId}
          documentos={documentos}
          licencias={licencias}
          contratos={contratos}
        />
        ) : (
          <p className="text-nota text-muted-foreground">Solo quien opera el proyecto sube y lista documentos desde aquí. Las licencias y sus PDF se ven en Licencias.</p>
        )}
      </div>
    </section>
  );
}
