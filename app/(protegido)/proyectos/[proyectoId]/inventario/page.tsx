import { notFound } from "next/navigation";
import { BandaTotales } from "@/components/inventario/banda-totales";
import { SinCoincidencias, SinUnidades } from "@/components/inventario/estados-vacios";
import { FiltrosInventarioControles } from "@/components/inventario/filtros-inventario";
import { TablaUnidades } from "@/components/inventario/tabla-unidades";
import {
  aplicarFiltros,
  hayFiltrosActivos,
  leerFiltros,
  type ParametrosBusqueda,
} from "@/lib/inventario";
import { puedeOperar } from "@/lib/permisos";
import { inventarioDelProyecto, unidadesDelProyecto } from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Inventario del proyecto.
 *
 * Server component: las dos consultas se resuelven en el render y el navegador
 * recibe HTML con las cifras dentro. El único componente cliente de la página
 * son los filtros, y lo único que hacen es escribir en la URL.
 *
 * **La página no calcula nada.** La banda sale de una fila de `v_inventario` y
 * la tabla de `v_unidades`; lo que ocurre en TypeScript es filtrar, ordenar y
 * formatear sobre renglones que la frontera de `lib/db/alcance.ts` ya acotó.
 */
export default async function PaginaInventario({
  params,
  searchParams,
}: {
  params: Promise<{ proyectoId: string }>;
  searchParams: Promise<ParametrosBusqueda>;
}) {
  const { proyectoId } = await params;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  // El mismo corte que el resumen: quien no alcanza el proyecto recibe un 404,
  // no un "no autorizado". **No es la frontera de seguridad** —esa es
  // `lib/db/alcance.ts`, cuyas puertas devolverían cero filas de todas formas—;
  // es que un 404 no confirma que el proyecto exista, y un 403 sí.
  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const filtros = leerFiltros(await searchParams);

  const [inventario, unidades] = await Promise.all([
    inventarioDelProyecto(alcance, proyectoId),
    unidadesDelProyecto(alcance, proyectoId),
  ]);

  const ruta = `/proyectos/${proyectoId}/inventario`;
  const visibles = aplicarFiltros(unidades, filtros);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-seccion font-semibold">Inventario</h1>
        <p className="text-nota text-muted-foreground">
          {proyecto.nombre} · cada renglón baja hasta el archivo del que salió
          cada pago.
        </p>
      </div>

      {/*
        `inventario` es null cuando el proyecto no tiene ni una unidad:
        `v_inventario` agrupa sobre `v_unidades` y sin filas no produce
        renglón. Pintar la banda en ceros ahí diría "cero unidades vendidas de
        cero", que se lee como un proyecto que va mal en vez de uno sin cargar.
      */}
      {inventario && <BandaTotales inventario={inventario} />}

      {unidades.length === 0 ? (
        <SinUnidades
          proyectoId={proyectoId}
          puedeCargar={puedeOperar(proyecto.rolProyecto, usuario.rol)}
        />
      ) : (
        <>
          <FiltrosInventarioControles
            filtros={filtros}
            resultados={visibles.length}
            total={unidades.length}
          />

          {visibles.length === 0 ? (
            <SinCoincidencias href={ruta} />
          ) : (
            <TablaUnidades unidades={visibles} filtros={filtros} ruta={ruta} />
          )}

          {hayFiltrosActivos(filtros) && visibles.length > 0 && (
            <p className="text-nota text-muted-foreground">
              Se muestran {visibles.length} de {unidades.length} unidades. La
              banda de totales de arriba sigue siendo la del proyecto completo:
              sale de una vista y no se recalcula al filtrar.
            </p>
          )}
        </>
      )}
    </div>
  );
}
