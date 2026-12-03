import { notFound } from "next/navigation";
import { FiltrosTrazabilidadControles } from "@/components/trazabilidad/filtros-trazabilidad";
import { Paginador } from "@/components/trazabilidad/paginador";
import { TablaTrazabilidad } from "@/components/trazabilidad/tabla-trazabilidad";
import { GUION, formatoEntero, formatoMoneda } from "@/lib/formato";
import { type ParametrosBusqueda } from "@/lib/inventario";
import {
  egresosPorPartida,
  paginaDelGasto,
  resumenDeTrazabilidad,
  trazabilidadDeGastos,
} from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import {
  enlaceDeVista,
  hayFiltros,
  leerFiltros,
  leerGastoPedido,
  leerOrigenAbierto,
  leerPagina,
  saltoDePagina,
  totalPaginas,
} from "@/lib/trazabilidad";
import { requiereSesion } from "@/lib/usuario";

/**
 * Trazabilidad de gastos — task 008.
 *
 * ---------------------------------------------------------------------------
 * Qué promete esta página, y qué NO
 * ---------------------------------------------------------------------------
 * Que cualquiera tome una cifra de gasto, haga clic y llegue al archivo, la
 * hoja y la fila exactos de donde salió. Es la respuesta a *"¿de dónde sacaste
 * ese número?"*, y el riesgo real de este proyecto es de confianza, no técnico.
 *
 * **Cubre gastos y solo gastos** — Decisión 4 del task, resuelta en (B) por Alex
 * el 11-ago-2026. La cobranza no se traza desde aquí aunque el dato exista
 * (`lectura.v_trazabilidad_cobranza`, migración 013). Si alguien señala los
 * $227,393,628.03 de cobrado, la respuesta está fuera de la aplicación.
 *
 * ---------------------------------------------------------------------------
 * La página no calcula nada, y no tiene un solo componente cliente
 * ---------------------------------------------------------------------------
 * Ni un `reduce()`, ni un `sort()`, ni un `filter()` sobre lo devuelto. El
 * conteo y el total del encabezado los produce Postgres en **una sola consulta**
 * por `agregarEn()`; el orden y los filtros van en el `where` y el `order by`.
 * Con paginación de servidor no podría ser de otra forma aunque se quisiera:
 * este componente solo tiene 50 renglones, que no son el universo.
 *
 * Filtros, página y renglón abierto viven en la URL: el formulario es un
 * `<form method="get">` y el paginador son ligas. De ahí sale gratis lo que el
 * §6 del task pide — **que un renglón se pueda compartir por liga, con su
 * bloque de origen ya abierto**, que es la mitad del valor de auditoría.
 */
export default async function PaginaTrazabilidad({
  params,
  searchParams,
}: {
  params: Promise<{ proyectoId: string }>;
  searchParams: Promise<ParametrosBusqueda>;
}) {
  const { proyectoId } = await params;
  const { alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  // El guardia de la Decisión 1. **404 y no "no tienes permiso"**: para quien no
  // alcanza el proyecto la página no existe, y un 403 confirmaría que sí — que
  // es justo lo que no se le quiere decir a alguien que está probando ids.
  //
  // No es la frontera. La frontera la ponen las puertas de `lib/db/alcance.ts`,
  // que devolverían cero filas igual. Esto es no ofrecer una pantalla que no le
  // toca: *"no se pide para después esconderlo"*.
  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const parametros = await searchParams;
  const filtros = leerFiltros(parametros);
  const gastoPedido = leerGastoPedido(parametros);

  // `?gasto=` es la puerta por la que entra el botón `[trazar]` de egresos, y no
  // dice en qué página cae el movimiento. Se resuelve aquí, y **manda sobre
  // `?pagina=` y `?origen=`**: quien llega por esa liga pidió un renglón
  // concreto, no una página.
  //
  // Si el movimiento no está —no existe, no lo alcanza, o los filtros lo dejan
  // fuera— se ignora y la página se comporta como si no viniera. Un id que no
  // aparece no merece un error: pedir un movimiento que no está en la vista es
  // un caso de uso.
  // Las tres van juntas: ubicar el gasto no depende del resumen ni de las
  // partidas. En serie costaba un viaje de ida y vuelta entero **justo en el
  // camino del botón `[trazar]`**, que es el recorrido de dos clics de la demo
  // y por tanto el que menos puede permitírselo.
  const [ubicacion, resumen, partidas] = await Promise.all([
    gastoPedido
      ? paginaDelGasto(alcance, proyectoId, filtros, gastoPedido)
      : null,
    resumenDeTrazabilidad(alcance, proyectoId, filtros),
    egresosPorPartida(alcance, proyectoId),
  ]);

  const paginaPedida = ubicacion ?? leerPagina(parametros);
  const abierto = ubicacion ? gastoPedido : leerOrigenAbierto(parametros);

  // ⚠️ Los movimientos van DESPUÉS y no en el `Promise.all` de arriba: de
  // `resumen` sale cuántas páginas hay, y sin ese número no se puede acotar la
  // página pedida. Quien pegue `?pagina=999` tiene que aterrizar en la última
  // con renglones, no en una vacía que se leería como "este proyecto no tiene
  // movimientos".
  const paginas = totalPaginas(resumen.movimientos);
  const pagina = Math.min(paginaPedida, paginas);

  const movimientos = await trazabilidadDeGastos(
    alcance,
    proyectoId,
    filtros,
    saltoDePagina(paginaPedida, resumen.movimientos),
  );

  const filtrado = hayFiltros(filtros);
  const ruta = `/proyectos/${proyectoId}/trazabilidad`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-seccion font-semibold">Trazabilidad de gastos</h1>
          <p className="text-nota text-muted-foreground">
            {proyecto.nombre} · de qué renglón del archivo salió cada peso.
          </p>
        </div>

        {/*
          🚨 El CSV apunta a los MISMOS parámetros que la pantalla, con la misma
          función que arma las demás ligas. Si esta liga los olvidara, el archivo
          traería 455 renglones cuando la pantalla muestra 46 — y nadie lo
          notaría hasta conciliar. Es el bug que este proyecto ya cometió dos
          veces, y aquí es el punto exacto donde volvería a cometerse.
        */}
        {resumen.movimientos > 0 && (
          <a
            href={`${ruta}/exportar${enlaceDeVista(filtros)}`}
            className="min-h-9 rounded-[6px] border px-3 py-1.5 text-dato hover:border-primary hover:text-primary"
          >
            Exportar CSV
          </a>
        )}
      </div>

      <FiltrosTrazabilidadControles
        filtros={filtros}
        partidas={partidas}
        ruta={ruta}
      />

      {/*
        El encabezado que el wireframe dibuja. Las dos cifras vienen de la MISMA
        consulta: un "455 movimientos" junto a la suma de 454 es una mentira
        barata de producir y difícil de notar.
      */}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-card border bg-card px-4 py-3 shadow-[var(--shadow)]">
        <span className="num text-dato font-semibold">
          {formatoEntero(resumen.movimientos)}
        </span>
        <span className="text-nota text-muted-foreground">
          {resumen.movimientos === 1 ? "movimiento" : "movimientos"}
          {filtrado ? " con estos filtros" : ""}
        </span>
        <span className="text-muted-foreground">·</span>
        {/*
          `total` es null cuando no hay nada que sumar —`sum()` sobre cero filas
          es NULL en Postgres, no cero— y se pinta como guion. Escribir $0.00 ahí
          sería inventar una afirmación financiera: "los movimientos suman cero"
          no es lo mismo que "no hay movimientos".
        */}
        <span className="num text-dato font-semibold">
          {resumen.total === null ? GUION : formatoMoneda(resumen.total)}
        </span>
      </div>

      {movimientos.length === 0 ? (
        // Dos vacíos distintos, y la diferencia importa: un filtro sin
        // resultados no puede verse igual que un proyecto sin gastos. El
        // primero se arregla quitando el filtro; el segundo, cargando datos.
        <div className="rounded-card border bg-card px-4 py-8 text-center shadow-[var(--shadow)]">
          <p className="text-nota text-muted-foreground">
            {filtrado
              ? "Ningún movimiento coincide con estos filtros."
              : "Este proyecto todavía no tiene gastos cargados."}
          </p>
        </div>
      ) : (
        <TablaTrazabilidad
          movimientos={movimientos}
          filtros={filtros}
          pagina={pagina}
          abierto={abierto}
          ruta={ruta}
        />
      )}

      <Paginador
        filtros={filtros}
        pagina={pagina}
        paginas={paginas}
        movimientos={resumen.movimientos}
        ruta={ruta}
      />
    </div>
  );
}
