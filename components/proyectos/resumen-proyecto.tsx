import Link from "next/link";
import { ChatAsistente } from "@/components/asistente/chat-asistente";
import { ADondeIr } from "@/components/proyectos/a-donde-ir";
import { DonaPresupuesto } from "@/components/proyectos/dona-presupuesto";
import { EncabezadoResumen } from "@/components/proyectos/encabezado-resumen";
import { GraficaCapitalAcumulado } from "@/components/proyectos/grafica-capital-acumulado";
import { GraficaEquilibrio } from "@/components/proyectos/grafica-equilibrio";
import { GraficaFlujoResumen } from "@/components/proyectos/grafica-flujo-resumen";
import { GraficaPresupuesto } from "@/components/proyectos/grafica-presupuesto";
import { GridKpis } from "@/components/proyectos/grid-kpis";
import { MiniaturaFachada } from "@/components/proyectos/fachada/miniatura-fachada";
import { MosaicoUnidades } from "@/components/proyectos/mosaico-unidades";
import { PanelCaja } from "@/components/proyectos/panel-caja";
import { PanelCobranza } from "@/components/proyectos/panel-cobranza";
import { PanelMetaVentas } from "@/components/proyectos/panel-meta-ventas";
import { PanelProximosCobros } from "@/components/proyectos/panel-proximos-cobros";
import type { PosicionEnMosaico } from "@/lib/queries/mosaico";
import { RecorridoVirtual } from "@/components/proyectos/recorrido-virtual";
import { Alerta } from "@/components/ui/alerta";
import { etiquetaFase, etiquetaTipo } from "@/lib/etiquetas";
import type {
  CajaDeCuenta,
  TotalesDeCaja,
  CapitalDeSocio,
  InventarioProyecto,
  MesAcumulado,
  MesDeCobranzaDelProyecto,
  MovimientoDeFlujo,
  PartidaContraPresupuesto,
  PylProyecto,
  ResumenProyecto as TipoResumenProyecto,
  UnidadDeCobranza,
  UnidadDeVenta,
  ValorProyecto,
} from "@/lib/queries/lectura";
import type { fachadaParaMiniatura } from "@/lib/queries/fachada";
import type { Proforma } from "@/lib/queries/proforma";

/**
 * El resumen del proyecto, al estilo "Rancho Las Águilas" (task 033).
 * Integra los cuatro paneles construidos en paralelo (Fase 3) sobre la base
 * común de la Fase 2, siguiendo el layout de §5 del task doc.
 *
 * `sinDatos` sigue exactamente el criterio de antes: los cuatro (`pyl`,
 * `valor`, `inventario`, `resumen`) cuelgan de la misma cadena —
 * `lectura.v_unidades` — así que son null o no null juntos; no hace falta
 * comprobar los cuatro por separado en el resto del archivo.
 */
export function ResumenProyecto({
  proyecto,
  pyl,
  valor,
  inventario,
  presupuesto,
  resumen,
  flujoAcumulado,
  flujoMensual,
  unidades,
  cobranzaPorUnidad,
  cobranzaMensual,
  caja,
  totalesCaja,
  capital,
  proforma,
  ultimaPromocion,
  posicionesMosaico,
  mosaicoUrl,
  fachada,
  puedeCargar,
  hayEgresos,
}: {
  proyecto: {
    id: string;
    nombre: string;
    tipo: string;
    fase: string;
    ubicacion: string | null;
    tourVirtualUrl: string | null;
    mosaicoRuta: string | null;
  };
  pyl: PylProyecto | null;
  valor: ValorProyecto | null;
  inventario: InventarioProyecto | null;
  /**
   * `v_real_vs_presupuesto` completo. Vacío cuando el proyecto no tiene ni
   * gastos ni presupuesto; entonces la sección no se pinta.
   */
  presupuesto: readonly PartidaContraPresupuesto[];
  resumen: TipoResumenProyecto | null;
  flujoAcumulado: readonly MesAcumulado[];
  flujoMensual: readonly MovimientoDeFlujo[];
  unidades: readonly UnidadDeVenta[];
  cobranzaPorUnidad: readonly UnidadDeCobranza[];
  cobranzaMensual: readonly MesDeCobranzaDelProyecto[];
  caja: readonly CajaDeCuenta[];
  totalesCaja: TotalesDeCaja;
  capital: readonly CapitalDeSocio[];
  proforma: Proforma | null;
  /** Fecha ISO de la corrida promovida más reciente, o `null` si ninguna. */
  ultimaPromocion: string | null;
  /** Posición de cada unidad sobre la foto del mosaico (migración 043), por `unidad_venta_id`. */
  posicionesMosaico: Record<string, PosicionEnMosaico>;
  /** Task 049: URL firmada de la foto del mosaico, o `undefined` (ruta protegida). */
  mosaicoUrl?: string;
  /** Task 066 Fase 7: la fachada del proyecto para la miniatura, o `null` si no tiene (entonces no se muestra nada). */
  fachada?: Awaited<ReturnType<typeof fachadaParaMiniatura>>;
  puedeCargar: boolean;
  /**
   * Distingue "sin nada" de "tiene gastos, falta inventario" — el caso real
   * de San Jerónimo (task 013 Fase 5, 2-sep-2026): 195 gastos cargados,
   * cero unidades de venta. `v_pyl`/`v_valor_proyecto`/`v_inventario`/
   * `v_resumen_proyecto` cuelgan de `v_unidades` y no producen fila sin al
   * menos una, así que sin esta distinción la pantalla le decía "sube el
   * Excel de gastos" a un proyecto que ya lo tenía.
   */
  hayEgresos: boolean;
}) {
  const sinDatos = !pyl || !valor || !inventario || !resumen;
  const hayPartidas = presupuesto.length > 0;
  // El último mes con movimiento: elegir el mayor de una lista ya calculada
  // por la vista no es aritmética financiera (task 034). `mes` es `YYYY-MM-01`,
  // así que el orden lexicográfico es el cronológico.
  const ultimoMesConMovimiento = flujoAcumulado.reduce<string | null>(
    (mayor, fila) => (mayor === null || fila.mes > mayor ? fila.mes : mayor),
    null,
  );

  return (
    <div className="space-y-6">
      {sinDatos ? (
        <>
          <header>
            <h1 className="text-seccion font-semibold">{proyecto.nombre}</h1>
            <p className="text-nota text-muted-foreground">
              {etiquetaTipo(proyecto.tipo)} · {etiquetaFase(proyecto.fase)}
            </p>
          </header>

          {proyecto.tourVirtualUrl && (
            <RecorridoVirtual url={proyecto.tourVirtualUrl} nombreProyecto={proyecto.nombre} />
          )}

          <Alerta
            titulo={
              hayEgresos
                ? "Ya tiene egresos cargados; falta el inventario de unidades"
                : "Este proyecto todavía no tiene datos"
            }
            texto={
              hayEgresos
                ? "Los gastos ya están cargados. Falta la lista de precios para calcular valor de proyecto, vendido, por vender y cobranza por unidad."
                : puedeCargar
                  ? "Sube el Excel de gastos y la lista de precios para que el dashboard tenga qué mostrar."
                  : "Este proyecto todavía no tiene datos cargados."
            }
          />
        </>
      ) : (
        <>
          <EncabezadoResumen
            proyecto={proyecto}
            inventario={inventario}
            ultimaPromocion={ultimaPromocion}
            ultimoMesConMovimiento={ultimoMesConMovimiento}
          />

          <GridKpis
            resumen={resumen}
            pyl={pyl}
            inventario={inventario}
            proforma={proforma}
          />

          <MosaicoUnidades
            unidades={[...unidades]}
            inventario={inventario}
            proyectoId={proyecto.id}
            mosaicoRuta={proyecto.mosaicoRuta}
            mosaicoUrl={mosaicoUrl}
            posiciones={posicionesMosaico}
          />

          {fachada && (
            <MiniaturaFachada
              proyectoId={proyecto.id}
              geometria={fachada.fachada.geometria}
              unidades={fachada.unidades}
            />
          )}

          {proyecto.tourVirtualUrl && (
            <RecorridoVirtual url={proyecto.tourVirtualUrl} nombreProyecto={proyecto.nombre} />
          )}

          <PanelMetaVentas resumen={resumen} valor={valor} />

          <PanelCobranza
            valor={valor}
            cobranza={[...cobranzaPorUnidad]}
            proyectoId={proyecto.id}
            pctCobrado={resumen.pct_cobrado}
          />

          <div className="grid gap-4 lg:grid-cols-2">
            <GraficaEquilibrio resumen={resumen} inventario={inventario} valor={valor} />
            <DonaPresupuesto presupuesto={presupuesto} resumen={resumen} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <GraficaFlujoResumen movimientos={flujoMensual} />
            <GraficaCapitalAcumulado flujo={flujoAcumulado} />
          </div>

          <div className="grid gap-4 rounded-card border bg-card p-4 shadow-[var(--shadow)] lg:grid-cols-2 lg:divide-x lg:divide-border">
            <PanelCaja cuentas={caja} totales={totalesCaja} />
            <div className="lg:pl-4">
              <PanelProximosCobros
                cobranzaMensual={cobranzaMensual}
                capital={capital}
                resumen={resumen}
                proyectoId={proyecto.id}
              />
            </div>
          </div>
        </>
      )}

      {hayPartidas && <GraficaPresupuesto presupuesto={presupuesto} />}

      {sinDatos && puedeCargar && (
        <Link
          href={`/proyectos/${proyecto.id}/carga`}
          className="inline-flex min-h-9 w-fit items-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
        >
          Ir a la zona de carga
        </Link>
      )}

      <ADondeIr proyectoId={proyecto.id} />

      {/*
        Task 024, Fase 2 — la segunda superficie del asistente: una sección
        más del resumen, en el flujo del documento, después de "A dónde ir".
        NO es un widget flotante (Alex, 6-sep-2026). Solo cuando hay datos:
        sin unidades ni egresos, todas las herramientas contestarían "no
        disponible" y la sección sería ruido. Es `"use client"` por su cuenta;
        si la API del asistente falla, el resto del resumen ya se pintó.
      */}
      {!sinDatos && (
        <ChatAsistente
          proyectoId={proyecto.id}
          nombreProyecto={proyecto.nombre}
          variante="compacto"
        />
      )}
    </div>
  );
}
