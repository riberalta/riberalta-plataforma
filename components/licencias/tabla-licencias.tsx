import { EnlaceDocumento } from "@/components/documentos/enlace-documento";
import { SubirDocumentoLicencia } from "@/components/licencias/subir-documento-licencia";
import { Badge, type VarianteBadge } from "@/components/ui/badge";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { GUION, formatoFecha } from "@/lib/formato";
import { estadoDeLicencia, ordenarLicencias, type EstadoDeLicencia } from "@/lib/licencias";
import type { LicenciaConAlerta } from "@/lib/queries/lectura";

const ALERTA: Record<LicenciaConAlerta["alerta"], { texto: string; variante: VarianteBadge }> = {
  vencida: { texto: "Vencida", variante: "vencida" },
  por_vencer: { texto: "Por vencer", variante: "por_vencer" },
  vigente: { texto: "Vigente", variante: "vigente" },
  sin_fecha: { texto: "Sin fecha", variante: "disponible" },
};

/**
 * Licencias y permisos (carta §03.6), sobre `lectura.v_licencias_alerta`.
 *
 * La alerta y los días restantes vienen de la vista, calculados contra
 * `current_date` en Postgres — esta tabla no decide cuándo algo está "por
 * vencer", solo pinta lo que ya llegó decidido (regla 2).
 *
 * El nombre y la dependencia se parten en varias líneas (Alex, 13-oct): hay
 * licencias de dos renglones de largo y, en una sola línea, empujaban la tabla
 * a scroll horizontal. Las fechas y el badge siguen sin partirse.
 *
 * Columna Documento (task 060): el PDF de la licencia si ya se subió; si no,
 * quien puede editar ve "Subir PDF" en la misma fila.
 */
/**
 * El distintivo de "¿ya la tenemos?" (pedido de Alex, 13-oct): obtenidas en
 * verde y arriba; la columna Alerta sigue diciendo si vence.
 */
const ESTADO: Record<EstadoDeLicencia, { texto: string; variante: VarianteBadge }> = {
  obtenida: { texto: "Obtenida", variante: "vigente" },
  en_tramite: { texto: "En trámite", variante: "apartada" },
  pendiente: { texto: "Pendiente", variante: "disponible" },
  no_aplica: { texto: "No aplica", variante: "disponible" },
};

export function TablaLicencias({
  licencias,
  proyectoId,
  puedeEditar,
}: {
  licencias: readonly LicenciaConAlerta[];
  proyectoId: string;
  puedeEditar: boolean;
}) {
  return (
    <Tabla>
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th className="w-10 text-right">#</Th>
          <Th>Estado</Th>
          <Th>Licencia</Th>
          <Th>Dependencia</Th>
          <Th>Vencimiento</Th>
          <Th>Responsable</Th>
          <Th>Alerta</Th>
          <Th>Documento</Th>
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {ordenarLicencias(licencias).map((l, i) => {
          const alerta = ALERTA[l.alerta];
          const estado = estadoDeLicencia(l);
          const chip = ESTADO[estado];
          return (
            <tr
              key={l.licencia_id}
              className={`whitespace-nowrap${estado === "obtenida" ? " bg-success/5" : ""}`}
            >
              {/* Numeradas en el orden en que se pintan: obtenidas primero (pedido de Alex, 13-oct). */}
              <Td className="num w-10 text-right text-muted-foreground">{i + 1}</Td>
              <Td>
                <Badge texto={estado === "obtenida" ? "✓ Obtenida" : chip.texto} variante={chip.variante} />
              </Td>
              <Td className="min-w-[14rem] max-w-[22rem] whitespace-normal text-pretty font-medium leading-snug">
                {l.nombre}
              </Td>
              <Td className="max-w-[12rem] whitespace-normal text-pretty leading-snug text-muted-foreground">
                {l.dependencia ?? GUION}
              </Td>
              <Td className="text-muted-foreground">
                {formatoFecha(l.fecha_vencimiento)}
              </Td>
              <Td className="text-muted-foreground">
                {l.responsable ?? GUION}
              </Td>
              <Td>
                <Badge texto={alerta.texto} variante={alerta.variante} />
              </Td>
              <Td>
                <CeldaDocumento
                  licencia={l}
                  proyectoId={proyectoId}
                  puedeEditar={puedeEditar}
                />
              </Td>
            </tr>
          );
        })}
      </CuerpoTabla>
    </Tabla>
  );
}

function CeldaDocumento({
  licencia,
  proyectoId,
  puedeEditar,
}: {
  licencia: LicenciaConAlerta;
  proyectoId: string;
  puedeEditar: boolean;
}) {
  if (licencia.documento_id) {
    return (
      <EnlaceDocumento
        proyectoId={proyectoId}
        documentoId={licencia.documento_id}
        nombre={licencia.documento_nombre ?? licencia.nombre}
      />
    );
  }
  if (puedeEditar) {
    return (
      <SubirDocumentoLicencia
        proyectoId={proyectoId}
        licenciaId={licencia.licencia_id}
      />
    );
  }
  return <span className="text-muted-foreground">{GUION}</span>;
}
