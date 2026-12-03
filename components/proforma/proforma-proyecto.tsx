import { KpisInformativosProforma } from "@/components/proforma/kpis-informativos-proforma";
import { TablaDevelopmentBudget } from "@/components/proforma/tabla-development-budget";
import { TablaResumenProforma } from "@/components/proforma/tabla-resumen-proforma";
import { TablaRubrosProforma } from "@/components/proforma/tabla-rubros-proforma";
import { Alerta } from "@/components/ui/alerta";
import { formatoFechaHora } from "@/lib/formato";
import type { ComparacionProforma } from "@/lib/queries/proforma";

/**
 * La pantalla de Proforma — task 023, C.1.
 *
 * "El objetivo de la app es reducir el pain de reporteo actualizando mes
 * con mes" (Alex, §0 del task): por eso ninguna sección aquí es la foto
 * sola — cada una la pone al lado de lo que el proyecto ya reporta.
 *
 * Server component de punta a punta, como el resto del producto. Nada se
 * calcula aquí: `lib/queries/proforma.ts` ya entrega los pares
 * proforma/real y el desglose informativo tal cual salen de la base.
 */
export function ProformaProyecto({
  proyecto,
  comparacion,
}: {
  proyecto: { nombre: string };
  comparacion: ComparacionProforma | null;
}) {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-seccion font-semibold">Proforma</h1>
        <p className="text-nota text-muted-foreground">
          {proyecto.nombre} · la foto inicial firmada, al lado de lo que el
          proyecto ya reporta.
        </p>
      </header>

      {!comparacion ? (
        <Alerta
          titulo="Este proyecto todavía no tiene un proforma paramétrico"
          texto="La foto inicial se siembra una vez, al arrancar el proyecto, con una herramienta de operador de confianza — no se sube desde esta pantalla (task 023 §4)."
        />
      ) : (
        <>
          <section className="space-y-2">
            <h2 className="text-cuerpo font-semibold">Resumen ejecutivo</h2>
            <TablaResumenProforma resumen={comparacion.resumen} />
            <p className="text-nota text-muted-foreground">
              Real a la fecha = lo cobrado y lo erogado hasta hoy. La utilidad y
              el margen reales se conocen al cierre; la utilidad proyectada
              está en el resumen del proyecto.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-cuerpo font-semibold">Por rubro</h2>
            <TablaRubrosProforma rubros={comparacion.rubros} />
          </section>

          <section className="space-y-2">
            <h2 className="text-cuerpo font-semibold">
              Indicadores del modelo original
            </h2>
            <KpisInformativosProforma proforma={comparacion.proforma} />
          </section>

          <section className="space-y-2">
            <h2 className="text-cuerpo font-semibold">Development Budget</h2>
            <TablaDevelopmentBudget
              developmentBudget={comparacion.proforma.development_budget}
            />
          </section>

          {comparacion.proforma.nota_metodologia && (
            <Alerta
              variante="neutro"
              titulo={`Congelado el ${formatoFechaHora(comparacion.proforma.creado_en)}`}
              texto={comparacion.proforma.nota_metodologia}
            />
          )}
        </>
      )}
    </div>
  );
}
