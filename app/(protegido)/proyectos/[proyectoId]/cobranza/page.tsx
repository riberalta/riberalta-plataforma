import { notFound } from "next/navigation";
import { FiltrosCobranzaControles } from "@/components/cobranza/filtros-cobranza";
import { GraficaMeses } from "@/components/cobranza/grafica-meses";
import { TablaMeses } from "@/components/cobranza/tabla-meses";
import { TablaUnidades } from "@/components/cobranza/tabla-unidades";
import { Alerta } from "@/components/ui/alerta";
import { enlaceDeVista, leerFiltros, vistaDeCobranza } from "@/lib/cobranza";
import { GUION, formatoEntero, formatoMoneda } from "@/lib/formato";
import { type ParametrosBusqueda } from "@/lib/inventario";
import {
  cobranzaMensual,
  cobranzaPorUnidad,
  valorDelProyecto,
} from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Cobranza del proyecto — task 006.
 *
 * ---------------------------------------------------------------------------
 * Lo que esta pantalla hace y ninguna otra
 * ---------------------------------------------------------------------------
 * Contesta cuánto entró y cuánto falta por entrar. Y **señala el descuadre del
 * millón**: hay $1,000,000.00 que entraron el 21-feb-2024 y no están aplicados a
 * ninguna unidad, así que el dashboard dice $227,393,628.03 de cobrado y esta
 * página suma $228,393,628.03.
 *
 * La diferencia entre que el cliente descubra eso solo y que la aplicación se lo
 * enseñe con su renglón y su cuenta es, con un riesgo de proyecto que es de
 * confianza, la razón de ser de la pantalla.
 *
 * ---------------------------------------------------------------------------
 * La banda muestra el proyecto ENTERO, aunque haya filtros
 * ---------------------------------------------------------------------------
 * Y lo dice, cuando los hay. Recalcularla sobre el subconjunto filtrado sería
 * agregar en la aplicación —lo que la regla 2 prohíbe— y además produciría el
 * peor efecto posible: filtrar un mes y ver cómo "baja" el cobrado del proyecto.
 *
 * Server component de punta a punta. Los filtros son un `<form method="get">` y
 * el CSV apunta a los mismos parámetros.
 */
export default async function PaginaCobranza({
  params,
  searchParams,
}: {
  params: Promise<{ proyectoId: string }>;
  searchParams: Promise<ParametrosBusqueda>;
}) {
  const { proyectoId } = await params;
  const { alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  // 404 y no "no tienes permiso": para quien no alcanza el proyecto la página no
  // existe. No es la frontera —esa la ponen las puertas de `lib/db/alcance.ts`—;
  // es no ofrecer una pantalla que no le toca.
  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const filtros = leerFiltros(await searchParams);

  const [meses, unidades, valor] = await Promise.all([
    cobranzaMensual(alcance, proyectoId),
    cobranzaPorUnidad(alcance, proyectoId),
    valorDelProyecto(alcance, proyectoId),
  ]);

  // Qué se reconcilia y qué se filtra lo decide `vistaDeCobranza()`, compartida
  // con la ruta del CSV. Vivía aquí suelto, y el code review comprobó que
  // cambiar `meses` por `mesesVisibles` no tumbaba una sola prueba.
  const { reconciliacion, conPlan, mesesVisibles, unidadesVisibles, filtrado } =
    vistaDeCobranza(meses, unidades, filtros);

  const ruta = `/proyectos/${proyectoId}/cobranza`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-seccion font-semibold">Cobranza</h1>
          <p className="text-nota text-muted-foreground">
            {proyecto.nombre} · cuánto entró, cuándo, y cuánto falta por entrar.
          </p>
        </div>

        <a
          href={`${ruta}/exportar${enlaceDeVista(filtros)}`}
          className="min-h-9 rounded-[6px] border px-3 py-1.5 text-dato hover:border-primary hover:text-primary"
        >
          Exportar CSV
        </a>
      </div>

      {/*
        El banner del estado sin plan de pagos. No es un "en construcción": dice
        qué se ve hoy y qué se va a ver cuando el dato exista, que es lo que
        distingue un estado vacío diseñado de uno parchado.
      */}
      {!conPlan && (
        <Alerta
          variante="neutro"
          titulo="Se muestra solo lo recibido"
          texto="Cuando se cargue el plan de pagos por contrato, esta vista va a mostrar programado, recibido y diferencia por mes."
        />
      )}

      {/* La banda de totales del proyecto. */}
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 rounded-card border bg-card px-4 py-3 shadow-[var(--shadow)]">
        <div>
          <span className="text-micro uppercase tracking-wide text-muted-foreground">
            Cobrado
          </span>{" "}
          <span className="num text-dato font-semibold">
            {valor ? formatoMoneda(valor.cobrado) : GUION}
          </span>
        </div>
        <div>
          <span className="text-micro uppercase tracking-wide text-muted-foreground">
            Por cobrar
          </span>{" "}
          <span className="num text-dato font-semibold">
            {valor?.por_cobrar == null
              ? GUION
              : formatoMoneda(valor.por_cobrar)}
          </span>
        </div>
        <div>
          <span className="text-micro uppercase tracking-wide text-muted-foreground">
            Pagos registrados
          </span>{" "}
          <span className="num text-dato font-semibold">
            {formatoEntero(reconciliacion.pagos)}
          </span>
        </div>

        {filtrado && (
          // Decirlo es la mitad del punto: sin esta línea, alguien que filtra un
          // mes lee la banda como el total de ese mes.
          <span className="text-nota text-muted-foreground">
            Estos totales son del proyecto completo, no de lo filtrado.
          </span>
        )}
      </div>

      <FiltrosCobranzaControles filtros={filtros} meses={meses} ruta={ruta} />

      <section className="space-y-2">
        <h2 className="text-nota font-semibold">Recibido por mes</h2>
        {mesesVisibles.length === 0 ? (
          <div className="rounded-card border bg-card px-4 py-8 text-center shadow-[var(--shadow)]">
            <p className="text-nota text-muted-foreground">
              {filtrado
                ? "Ningún mes coincide con estos filtros."
                : "Este proyecto todavía no tiene pagos registrados."}
            </p>
          </div>
        ) : (
          <>
            {/*
              La gráfica y la tabla reciben el mismo `mesesVisibles` (task 027):
              lo que se filtra se filtra en las dos, y `conPlan` decide en las
              dos si programado aparece o no.
            */}
            <GraficaMeses
              meses={mesesVisibles}
              conPlan={conPlan}
              filtrado={filtrado}
            />
            <TablaMeses
              meses={mesesVisibles}
              reconciliacion={reconciliacion}
              conPlan={conPlan}
              filtrado={filtrado}
            />
          </>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-nota font-semibold">Avance por unidad</h2>
        {unidadesVisibles.length === 0 ? (
          <div className="rounded-card border bg-card px-4 py-8 text-center shadow-[var(--shadow)]">
            <p className="text-nota text-muted-foreground">
              {filtrado
                ? "Ninguna unidad coincide con estos filtros."
                : "Este proyecto todavía no tiene unidades vendidas."}
            </p>
          </div>
        ) : (
          <TablaUnidades
            unidades={unidadesVisibles}
            proyectoId={proyectoId}
            filtrado={filtrado}
          />
        )}
      </section>
    </div>
  );
}
