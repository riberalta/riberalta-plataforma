import { notFound } from "next/navigation";
import { ResumenProyecto } from "@/components/proyectos/resumen-proyecto";
import { puedeOperar } from "@/lib/permisos";
import {
  cajaPorCuenta,
  totalesDeCaja,
  capitalDelProyecto,
  cobranzaMensual,
  cobranzaPorUnidad,
  egresosPorPartida,
  flujoAcumulado,
  flujoMensual,
  inventarioDelProyecto,
  pylDelProyecto,
  realVsPresupuesto,
  resumenDelProyecto,
  unidadesDelProyecto,
  valorDelProyecto,
} from "@/lib/queries/lectura";
import { ultimaPromocion } from "@/lib/queries/ingesta";
import { fachadaParaMiniatura } from "@/lib/queries/fachada";
import { firmarRutas } from "@/lib/firmas-de-imagen";
import { posicionesDelMosaico } from "@/lib/queries/mosaico";
import { proformaDelProyecto } from "@/lib/queries/proforma";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

export default async function PaginaProyecto({
  params,
}: {
  params: Promise<{ proyectoId: string }>;
}) {
  const { proyectoId } = await params;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  // Una sola tanda, nada en cascada — el resumen estilo Águilas (task 033)
  // suma ocho consultas más a las cinco que ya traía este resumen; todas
  // cuelgan del mismo `Promise.all` para que no haya una segunda vuelta a la
  // base por cada panel nuevo.
  const [
    pyl,
    valor,
    inventario,
    egresos,
    presupuesto,
    resumen,
    flujoAcum,
    flujo,
    unidades,
    cobranzaUnidad,
    cobranzaMens,
    caja,
    totalesCaja,
    capital,
    proforma,
    ultimaCorridaPromovida,
    posicionesMosaico,
    fachada,
  ] = await Promise.all([
    pylDelProyecto(alcance, proyectoId),
    valorDelProyecto(alcance, proyectoId),
    inventarioDelProyecto(alcance, proyectoId),
    egresosPorPartida(alcance, proyectoId),
    realVsPresupuesto(alcance, proyectoId),
    resumenDelProyecto(alcance, proyectoId),
    flujoAcumulado(alcance, proyectoId),
    flujoMensual(alcance, proyectoId),
    unidadesDelProyecto(alcance, proyectoId),
    cobranzaPorUnidad(alcance, proyectoId),
    cobranzaMensual(alcance, proyectoId),
    cajaPorCuenta(alcance, proyectoId),
    totalesDeCaja(alcance, proyectoId),
    capitalDelProyecto(alcance, proyectoId),
    proformaDelProyecto(alcance, proyectoId),
    ultimaPromocion(alcance, proyectoId),
    posicionesDelMosaico(alcance, proyectoId),
    // Task 066 Fase 7: la miniatura del alzado (null si el proyecto no tiene fachada).
    fachadaParaMiniatura(alcance, proyectoId),
  ]);

  // Task 049: la foto del mosaico se firma aquí, no por una ruta por imagen.
  const mosaicoUrl = proyecto.mosaicoRuta
    ? (await firmarRutas([proyecto.mosaicoRuta]))[proyecto.mosaicoRuta]
    : undefined;

  return (
    <ResumenProyecto
      mosaicoUrl={mosaicoUrl}
      fachada={fachada}
      proyecto={proyecto}
      pyl={pyl}
      valor={valor}
      inventario={inventario}
      presupuesto={presupuesto}
      resumen={resumen}
      flujoAcumulado={flujoAcum}
      flujoMensual={flujo}
      unidades={unidades}
      cobranzaPorUnidad={cobranzaUnidad}
      cobranzaMensual={cobranzaMens}
      caja={caja}
      totalesCaja={totalesCaja}
      capital={capital}
      proforma={proforma}
      ultimaPromocion={ultimaCorridaPromovida}
      posicionesMosaico={posicionesMosaico}
      puedeCargar={puedeOperar(proyecto.rolProyecto, usuario.rol)}
      hayEgresos={egresos.length > 0}
    />
  );
}
