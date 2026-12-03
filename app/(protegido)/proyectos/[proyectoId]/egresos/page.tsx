import { notFound } from "next/navigation";
import { BandaEgresos } from "@/components/egresos/banda-egresos";
import { BannerSinBaseline } from "@/components/egresos/banner-sin-baseline";
import { TablaPartidas } from "@/components/egresos/tabla-partidas";
import { SinEgresos } from "@/components/egresos/sin-egresos";
import { filasDeEgresos, hayBaseline } from "@/lib/egresos";
import { type ParametrosBusqueda } from "@/lib/inventario";
import { puedeOperar } from "@/lib/permisos";
import {
  egresosPorPartida,
  movimientosDePartida,
  pylDelProyecto,
  realVsPresupuesto,
  totalMovimientos,
} from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Egresos por partida.
 *
 * Server component de punta a punta: la partida abierta vive en la URL
 * (`?partida=<id>`) y sus movimientos se resuelven en el render, igual que los
 * filtros del inventario. No hay componente cliente en esta página.
 *
 * **La página no calcula nada.** El erogado de la banda sale de `v_pyl`, el
 * reparto por partida de `v_egresos_por_partida` —con su `pct_del_total`
 * calculado por la vista desde la 016— y el conteo de movimientos lo cuenta
 * Postgres.
 */
export default async function PaginaEgresos({
  params,
  searchParams,
}: {
  params: Promise<{ proyectoId: string }>;
  searchParams: Promise<ParametrosBusqueda>;
}) {
  const { proyectoId } = await params;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  // Segunda de las tres capas de la Decisión 4: el menú solo lista lo que el
  // usuario alcanza, esto corta a quien pegue la URL, y la frontera de
  // `lib/db/alcance.ts` corta los datos (era RLS hasta el task 019).
  // **404 y no "no tienes permiso"**: para quien no alcanza el proyecto, la
  // página no existe, y un 403 confirmaría que sí.
  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const parametros = await searchParams;
  const partidaPedida =
    typeof parametros.partida === "string" ? parametros.partida : null;

  // Las cuatro consultas de una vez. `realVsPresupuesto` va aquí y no detrás de
  // una consulta de existencia, aunque cueste traer once renglones que a veces
  // no se pintan: **eran dos peticiones a PostgREST, o sea dos instantes**, y si
  // el baseline se borraba entre una y otra la pantalla creía que sí había y
  // pintaba once partidas con 100 % de sobregiro. Lo levantó el code review.
  const [pyl, partidas, presupuesto, movimientos] = await Promise.all([
    pylDelProyecto(alcance, proyectoId),
    egresosPorPartida(alcance, proyectoId),
    realVsPresupuesto(alcance, proyectoId),
    totalMovimientos(alcance, proyectoId),
  ]);

  const conBaseline = hayBaseline(presupuesto);
  const filas = filasDeEgresos(partidas, presupuesto);

  // La partida pedida por la URL solo se abre si existe en este proyecto. Un id
  // inventado o de otro proyecto no abre nada, en vez de mostrar un bloque
  // vacío que se leería como "esta partida no tiene movimientos".
  const partidaAbierta =
    partidaPedida && partidas.some((p) => p.partida_id === partidaPedida)
      ? partidaPedida
      : null;

  const movimientosDeLaPartida = partidaAbierta
    ? await movimientosDePartida(alcance, proyectoId, partidaAbierta)
    : [];

  const ruta = `/proyectos/${proyectoId}/egresos`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-seccion font-semibold">Egresos</h1>
        <p className="text-nota text-muted-foreground">
          {proyecto.nombre} · a dónde se fue el dinero, y de qué renglón del
          archivo salió cada peso.
        </p>
      </div>

      {/*
        🚨 **La condición es `filas`, no `partidas`.** Un proyecto con
        presupuesto cargado y cero gastos —uno que no ha arrancado obra— tiene
        `partidas.length === 0`, y con la condición anterior la página decía
        "todavía no hay gastos cargados" y **escondía el presupuesto entero**:
        la banda, el banner, la tabla y hasta el botón de exportar. Justo el
        caso donde el cero es información. Lo levantó el code review.
      */}
      {filas.length === 0 ? (
        <SinEgresos
          proyectoId={proyectoId}
          puedeCargar={puedeOperar(proyecto.rolProyecto, usuario.rol)}
        />
      ) : (
        <>
          <BandaEgresos
            erogado={pyl?.egresos_totales ?? null}
            partidas={partidas.length}
            movimientos={movimientos}
          />

          {!conBaseline && (
            <BannerSinBaseline
              puedeCargar={puedeOperar(proyecto.rolProyecto, usuario.rol)}
            />
          )}

          <TablaPartidas
            filas={filas}
            presupuesto={presupuesto}
            movimientos={movimientosDeLaPartida}
            partidaAbierta={partidaAbierta}
            totalErogado={pyl?.egresos_totales ?? null}
            totalMovimientos={movimientos}
            ruta={ruta}
            hrefTrazabilidad={`/proyectos/${proyectoId}/trazabilidad`}
          />

          <a
            href={`${ruta}/exportar`}
            className="inline-flex min-h-9 items-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
          >
            Exportar CSV
          </a>
        </>
      )}
    </div>
  );
}
