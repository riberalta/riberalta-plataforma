import { notFound } from "next/navigation";
import { DetalleUnidad } from "@/components/inventario/detalle-unidad";
import { hoyIso } from "@/lib/formato";
import { puedeOperar } from "@/lib/permisos";
import {
  cobranzaDeUnidad,
  composicionDeUnidad,
  estadoDeCuentaDeUnidad,
  trazabilidadDeCobranzaDeUnidad,
  unidadDeVenta,
} from "@/lib/queries/lectura";
import { esImagenGuardada } from "@/lib/expediente";
import { firmarRutas } from "@/lib/firmas-de-imagen";
import { expedienteDeUnidad } from "@/lib/queries/expediente";
import { claveEnFachadaDeUnidad } from "@/lib/queries/fachada";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Detalle de una unidad de venta.
 *
 * **Ruta propia y no panel lateral.** El caso que lo exige está en el wireframe:
 * mandarle una unidad a un socio por mensaje, y un panel no tiene URL. Además
 * `/cobranza` va a abrir este mismo detalle, y una ruta se enlaza desde dos
 * módulos sin duplicar estado.
 *
 * Las rutas interceptoras de Next (`@panel/(.)[unidadVentaId]`) darían las dos
 * cosas y **deliberadamente no se usan todavía**: es el rincón más frágil del
 * App Router, la versión instalada es la 16.3.0, y la Fase 2 es la que el
 * roadmap prohíbe sacrificar. Se agregan después sin tocar el componente.
 */
export default async function PaginaUnidad({
  params,
}: {
  params: Promise<{ proyectoId: string; unidadVentaId: string }>;
}) {
  const { proyectoId, unidadVentaId } = await params;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const unidad = await unidadDeVenta(alcance, proyectoId, unidadVentaId);
  if (!unidad) notFound();

  // Las restantes solo tienen sentido una vez que se sabe que la unidad
  // existe y es alcanzable; lanzarlas antes sería pedirle a la base cinco
  // consultas que van a devolver vacío para un 404.
  const [componentes, meses, pagos, estadoDeCuenta, expediente, claveEnFachada] = await Promise.all([
    composicionDeUnidad(alcance, proyectoId, unidadVentaId),
    cobranzaDeUnidad(alcance, proyectoId, unidadVentaId),
    trazabilidadDeCobranzaDeUnidad(alcance, proyectoId, unidadVentaId),
    estadoDeCuentaDeUnidad(alcance, proyectoId, unidadVentaId),
    expedienteDeUnidad(alcance, proyectoId, unidadVentaId),
    // Task 066 Fase 7: solo hay enlace si el proyecto tiene fachada y la unidad lugar en ella.
    claveEnFachadaDeUnidad(alcance, proyectoId, unidadVentaId),
  ]);

  // Task 049: las imágenes se firman aquí, en una llamada, con el expediente
  // ya acotado por el alcance — no una ruta protegida por cada `<img>`.
  const firmadas = await firmarRutas(
    // Solo imágenes. Los PDF (task 059) NO se firman en lote: traen datos del
    // comprador y una firma de 1 h en el HTML es más de lo que hace falta;
    // el visor los pide por `…/archivo/[id]?ver=1` (sesión + 600 s).
    expediente.filter((a) => esImagenGuardada(a.ruta_storage)).map((a) => a.ruta_storage),
  );
  const expedienteConUrls = expediente.map((a) =>
    a.ruta_storage && firmadas[a.ruta_storage] ? { ...a, url_firmada: firmadas[a.ruta_storage] } : a,
  );

  return (
    <DetalleUnidad
      unidad={unidad}
      componentes={componentes}
      meses={meses}
      pagos={pagos}
      estadoDeCuenta={estadoDeCuenta}
      expediente={expedienteConUrls}
      puedeEditar={puedeOperar(proyecto.rolProyecto, usuario.rol)}
      // El "hoy" que limita las fechas sale del servidor y de la misma función
      // que usa la Server Action. El reloj de la máquina del usuario es un dato
      // del usuario, y el límite es una regla de negocio: quien tenga la fecha
      // adelantada no debe poder capturar una venta del mes que viene.
      hoy={hoyIso()}
      hrefInventario={`/proyectos/${proyectoId}/inventario`}
      hrefFachada={
        claveEnFachada === null
          ? null
          : `/proyectos/${proyectoId}/fachada?unidad=${encodeURIComponent(claveEnFachada)}`
      }
    />
  );
}
