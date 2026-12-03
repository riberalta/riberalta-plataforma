import { Alerta } from "@/components/ui/alerta";
import { Badge } from "@/components/ui/badge";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import type { ClaseDeCifra } from "@/lib/documentos-libres/candado-cifras";
import { CITA_MANUAL } from "@/lib/documentos-libres/correcciones";
import type { Interpretacion } from "@/lib/documentos-libres/interpretar";
import { formatoFecha, formatoMes } from "@/lib/formato";
import { dineroExacto } from "./formato";

/**
 * "Esto es lo que entendí" — task 062 §3.6, bloque 1. Lo que el agente leyó,
 * cada dato con su página y su cita, y lo que el candado dice de él: si
 * aparece literal en el documento o hay que revisarlo. Las dudas van arriba.
 */

export const ETIQUETA_TIPO: Record<string, string> = {
  venta: "Contrato de venta / plan de pagos",
  obra: "Contrato de obra",
  terreno: "Documento de terreno",
  otro: "Otro documento",
};

const ETIQUETA_CONCEPTO: Record<string, string> = {
  apartado: "Apartado",
  anticipo: "Anticipo",
  mensualidad: "Mensualidad",
  finiquito: "Finiquito",
  escrituracion: "Escrituración",
  otro: "Pago",
};

export function valorLegible(clase: ClaseDeCifra, valor: string): string {
  switch (clase) {
    case "monto":
      return dineroExacto(valor);
    case "porcentaje":
      return `${valor}%`;
    case "fecha":
      return formatoFecha(valor);
    case "mes":
      return formatoMes(`${valor}-01`);
    default:
      return valor;
  }
}

function enlaceDePagina(proyectoId: string, documentoId: string, pagina: number | null): string {
  return `/proyectos/${proyectoId}/documento/${documentoId}?ver=1${pagina ? `#page=${pagina}` : ""}`;
}

export function LoQueEntendi({
  proyectoId,
  documentoId,
  interpretacion,
}: {
  proyectoId: string;
  documentoId: string;
  interpretacion: Interpretacion;
}) {
  const abiertas = interpretacion.dudas.filter((d) => !d.resuelta);
  const resueltas = interpretacion.dudas.filter((d) => d.resuelta);
  const pagos = interpretacion.plan?.pagos ?? [];

  return (
    <section className="space-y-4 rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-titulo font-semibold">Esto es lo que entendí</h2>
          <p className="text-nota text-muted-foreground">
            {ETIQUETA_TIPO[interpretacion.tipo] ?? interpretacion.tipo}
            {interpretacion.unidadEtiqueta ? ` · unidad ${interpretacion.unidadEtiqueta}` : ""}
          </p>
        </div>
        <a
          href={enlaceDePagina(proyectoId, documentoId, null)}
          target="_blank"
          rel="noreferrer"
          className="text-nota text-primary underline underline-offset-2 hover:no-underline"
        >
          Abrir el documento
        </a>
      </div>

      {interpretacion.resumen && <p className="text-dato">{interpretacion.resumen}</p>}

      {abiertas.length > 0 && (
        <Alerta
          variante="warn"
          titulo={`${abiertas.length} punto(s) por revisar antes de aplicar`}
          texto={
            <ul className="list-disc space-y-1 pl-5">
              {abiertas.map((d, i) => (
                <li key={`${d.codigo}-${i}`}>{d.mensaje}</li>
              ))}
            </ul>
          }
        />
      )}
      {resueltas.length > 0 && (
        <ul className="space-y-1 text-nota text-success">
          {resueltas.map((d, i) => (
            <li key={`${d.codigo}-${i}`}>✓ Revisado: {d.mensaje}</li>
          ))}
        </ul>
      )}

      {interpretacion.campos.length > 0 && (
        <Tabla>
          <EncabezadoTabla>
            <tr>
              <Th>Dato</Th>
              <Th>Valor</Th>
              <Th>De dónde salió</Th>
              <Th>Candado</Th>
            </tr>
          </EncabezadoTabla>
          <CuerpoTabla>
            {interpretacion.campos.map((c) => {
              const manual = c.cita === CITA_MANUAL;
              // Task 064: la periodicidad es texto pero sí pasa por candado.
              const sinCandado = c.clase === "texto" && !c.clave.endsWith(":periodicidad");
              return (
                <tr key={c.clave} className={!c.respaldo && !sinCandado ? "bg-warning/6" : undefined}>
                  <Td>{c.etiqueta}</Td>
                  <Td className="tabular-nums">{valorLegible(c.clase, c.valor)}</Td>
                  <Td className="max-w-[28rem] text-nota text-muted-foreground">
                    {manual ? (
                      "Corregido a mano"
                    ) : (
                      <>
                        {c.pagina ? (
                          <a
                            href={enlaceDePagina(proyectoId, documentoId, c.pagina)}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary underline underline-offset-2 hover:no-underline"
                          >
                            Pág. {c.pagina}
                          </a>
                        ) : null}
                        {c.cita ? <span className="block italic">“{c.cita}”</span> : null}
                      </>
                    )}
                  </Td>
                  <Td>
                    {sinCandado ? (
                      <span className="text-micro text-muted-foreground">—</span>
                    ) : c.respaldo ? (
                      <Badge texto="En el documento" variante="vigente" />
                    ) : (
                      <Badge texto="Revisar" variante="por_vencer" />
                    )}
                  </Td>
                </tr>
              );
            })}
          </CuerpoTabla>
        </Tabla>
      )}

      {pagos.length > 0 && (
        <details className="rounded-[6px] border p-3" open={pagos.length <= 12}>
          <summary className="cursor-pointer text-dato font-semibold">
            Calendario que resulta: {pagos.length} pagos · total {dineroExacto(interpretacion.plan?.total)}
          </summary>
          <p className="mt-1 text-micro text-muted-foreground">
            Lo arma el sistema a partir de los términos del contrato (no el agente). &quot;Día hábil&quot; = lunes a
            viernes; si un pago cae en día feriado, corrígelo abajo.
          </p>
          <Tabla className="mt-2">
            <EncabezadoTabla>
              <tr>
                <Th className="text-right">#</Th>
                <Th>Concepto</Th>
                <Th>Fecha</Th>
                <Th className="text-right">Monto</Th>
              </tr>
            </EncabezadoTabla>
            <CuerpoTabla>
              {pagos.map((p) => (
                <tr key={p.origen}>
                  <Td className="text-right tabular-nums">{p.numero}</Td>
                  <Td>{ETIQUETA_CONCEPTO[p.concepto] ?? p.concepto}</Td>
                  <Td>{p.fecha ? formatoFecha(p.fecha) : <span className="text-warning">por definir</span>}</Td>
                  <Td className="text-right tabular-nums">{dineroExacto(p.monto)}</Td>
                </tr>
              ))}
            </CuerpoTabla>
          </Tabla>
        </details>
      )}
    </section>
  );
}
