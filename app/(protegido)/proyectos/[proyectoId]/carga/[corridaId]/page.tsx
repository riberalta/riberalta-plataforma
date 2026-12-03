import { notFound } from "next/navigation";
import { VistaDocumento } from "@/components/ingesta/confirmacion-documento/vista-documento";
import { EncabezadoCorrida } from "@/components/ingesta/encabezado-corrida";
import { ListaColapsada } from "@/components/ingesta/lista-colapsada";
import { TotalesDeCorrida } from "@/components/ingesta/totales-de-corrida";
import { PanelDeImpacto } from "@/components/ingesta/panel-de-impacto";
import { RenglonDudoso } from "@/components/ingesta/renglon-dudoso";
import { estadoDeTarjeta, esLayoutNoReconocido } from "@/lib/carga";
import { puedeOperar } from "@/lib/permisos";
import { formatoFechaHora } from "@/lib/formato";
import { contextoDeInterpretacion } from "@/lib/queries/documentos-libres";
import { corridaPorId, perfilDeCorrida, renglonesDeCorrida, totalesDeCorrida } from "@/lib/queries/ingesta";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * La corrida individual: bandeja de revisión y panel de impacto — task 010
 * §2-3, task 022 Fase D.
 *
 * Server Component para el esqueleto (mismo patrón que `/carga`): la corrida,
 * su perfil y todos sus renglones se leen de una vez y se separan en memoria
 * entre "dudosos" (`estado = propuesto`, necesitan revisión) y "ya cuadran"
 * (todo lo demás menos `descartado`). La interactividad —aprobar, corregir,
 * descartar, simular, promover— vive en los componentes cliente que reciben
 * esos datos ya resueltos.
 */
export default async function PaginaCorrida({
  params,
}: {
  params: Promise<{ proyectoId: string; corridaId: string }>;
}) {
  const { proyectoId, corridaId } = await params;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const corrida = await corridaPorId(alcance, proyectoId, corridaId);
  if (!corrida) notFound();

  // Task 062: la lectura de un documento tiene su propia pantalla
  // ("lo que entendí", "corrige o decide", "así cambia la base").
  if (corrida.modo === "documento") {
    const opera = puedeOperar(proyecto.rolProyecto, usuario.rol);
    // Un contrato leído trae compradores, precios y su texto: solo quien
    // opera, igual que la ruta del documento (review del 062).
    if (!opera) notFound();
    const [renglones, contexto] = await Promise.all([
      renglonesDeCorrida(alcance, proyectoId, corridaId),
      opera ? contextoDeInterpretacion(alcance, proyectoId, corrida.documentoId) : Promise.resolve(null),
    ]);
    return (
      <VistaDocumento
        proyectoId={proyectoId}
        corrida={corrida}
        opera={opera}
        renglones={{ total: renglones.length, propuestos: renglones.filter((r) => r.estado === "propuesto").length }}
        unidades={contexto?.unidades.map((u) => ({ id: u.id, etiqueta: u.etiqueta })) ?? []}
        partidas={contexto?.partidas.map((p) => ({ id: p.id, nombre: p.nombre })) ?? []}
      />
    );
  }

  const [perfil, renglones, totales] = await Promise.all([
    perfilDeCorrida(alcance, corrida.perfilId),
    renglonesDeCorrida(alcance, proyectoId, corridaId),
    totalesDeCorrida(alcance, proyectoId, corridaId),
  ]);

  const dudosos = renglones.filter((r) => r.estado === "propuesto");
  const yaCuadran = renglones.filter((r) => r.estado !== "propuesto" && r.estado !== "descartado");
  const opera = puedeOperar(proyecto.rolProyecto, usuario.rol);
  const estado = estadoDeTarjeta(corrida);

  return (
    <div className="space-y-6">
      <EncabezadoCorrida corrida={corrida} perfil={perfil} proyectoId={proyectoId} />

      {esLayoutNoReconocido(corrida) ? (
        <p className="text-nota text-muted-foreground">
          Esta corrida no llegó a leer ningún renglón — el archivo no coincidió
          con ningún formato conocido. No hay nada que revisar aquí.
        </p>
      ) : estado === "en_proceso" ? (
        <p className="text-nota text-muted-foreground">
          Todavía se está procesando. Vuelve a esta página en un momento.
        </p>
      ) : estado === "error" ? (
        <p className="text-nota text-muted-foreground">
          Esta corrida terminó en error. Usa &ldquo;Reintentar&rdquo; desde la tarjeta del
          módulo en la zona de carga.
        </p>
      ) : estado === "rechazada" ? (
        // Task 026, hallazgo HIGH del code review: sin esta rama, una corrida
        // descartada con renglones dudosos caía al bloque de abajo y la
        // bandeja seguía ofreciendo aprobar/corregir/descartar sobre un
        // archivo que el usuario ya tiró. Las acciones por renglón también
        // rechazan ahora una corrida que no esté `en_revision`.
        <p className="text-nota text-muted-foreground">
          Esta corrida fue descartada
          {corrida.terminadaEn ? ` el ${formatoFechaHora(corrida.terminadaEn)}` : ""}.
          Ningún dato se importó y no hay nada que revisar. Si el archivo sí
          era el correcto, súbelo de nuevo desde la zona de carga.
        </p>
      ) : (
        <>
          {dudosos.length > 0 ? (
            <div className="space-y-4">
              <h2 className="text-titulo font-semibold">
                {dudosos.length} renglón(es) por revisar
              </h2>
              {dudosos.map((renglon) => (
                <RenglonDudoso
                  key={renglon.id}
                  proyectoId={proyectoId}
                  corridaId={corridaId}
                  renglon={renglon}
                  puedeOperar={opera}
                />
              ))}
            </div>
          ) : (
            estado === "en_revision" && (
              <p className="text-nota text-muted-foreground">
                Nada por revisar — todos los renglones ya cuadran.
              </p>
            )
          )}

          <TotalesDeCorrida totales={totales} />

          <ListaColapsada renglones={yaCuadran} />

          {estado === "en_revision" &&
            (opera ? (
              <PanelDeImpacto
                proyectoId={proyectoId}
                corridaId={corridaId}
                bloqueado={dudosos.length > 0}
                motivoBloqueo={
                  dudosos.length > 0
                    ? "Quedan renglones por revisar — aprueba, corrige o descarta todos antes de ver el impacto."
                    : null
                }
              />
            ) : (
              <p className="text-nota text-muted-foreground">
                Tu rol en este proyecto no puede promover corridas.
              </p>
            ))}

          {estado === "promovida" && (
            <p className="rounded-card border border-success/30 bg-success/10 p-4 text-dato text-success">
              Promovida el {formatoFechaHora(corrida.promovidaEn)}. El dashboard ya
              refleja este cambio.
            </p>
          )}
        </>
      )}
    </div>
  );
}
