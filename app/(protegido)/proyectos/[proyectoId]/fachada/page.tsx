import Link from "next/link";
import { notFound } from "next/navigation";
import { Alerta } from "@/components/ui/alerta";
import { BandaTotales } from "@/components/inventario/banda-totales";
import { FachadaComercial } from "@/components/proyectos/fachada/fachada-comercial";
import { normalizarClave, rutaDeMedioEnBucket } from "@/lib/fachada/geometria";
import { firmarRutas } from "@/lib/firmas-de-imagen";
import { fachadaConUnidadesYEstado } from "@/lib/queries/fachada";
import { inventarioDelProyecto } from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Fachada comercial del proyecto — task 066, Fase 5.
 *
 * Server component. La geometría (dónde va cada unidad) sale de
 * `canonico.fachadas` y lo que se pinta (estatus, precio, cobranza, m²) de
 * `lectura.v_fachada_unidades`; las dos lecturas pasan por las puertas de
 * `lib/db/alcance.ts` (`fachadaConUnidades`). Los KPIs de arriba son la banda
 * del inventario, tal cual de `lectura.v_inventario`. **La página no calcula nada.**
 */
export default async function PaginaFachada({
  params,
  searchParams,
}: {
  params: Promise<{ proyectoId: string }>;
  searchParams: Promise<{ unidad?: string | string[] }>;
}) {
  const { proyectoId } = await params;
  const { unidad: unidadPedida } = await searchParams;
  const { alcance } = await requiereSesion();
  const proyecto = (await proyectosVisibles(alcance)).find((p) => p.id === proyectoId);
  // 404 y no 403: no confirmar que el proyecto existe. La frontera real es `alcance.ts`.
  if (!proyecto) notFound();

  const datos = await fachadaConUnidadesYEstado(alcance, proyectoId);

  const encabezado = (
    <div>
      <h1 className="text-seccion font-semibold">Fachada</h1>
      <p className="text-nota text-muted-foreground">
        {proyecto.nombre} · cada unidad en su lugar, con el color de la capa que elijas.
      </p>
    </div>
  );

  // La geometría guardada no pasa el validador: se dice sin el detalle (queda en el log del servidor).
  if (datos.estado === "invalida") {
    return (
      <div className="space-y-4">
        {encabezado}
        <Alerta
          variante="warn"
          titulo="La geometría guardada no es válida"
          texto="Este proyecto tiene una fachada cargada, pero no se puede mostrar. Avisa a quien la cargó para que la suba de nuevo."
        />
      </div>
    );
  }

  if (datos.estado === "sin_fachada") {
    return (
      <div className="space-y-4">
        {encabezado}
        <section className="rounded-card border bg-card p-6 shadow-[var(--shadow)]">
          <h2 className="text-titulo font-semibold">Este proyecto todavía no tiene fachada</h2>
          <p className="mt-1 text-dato text-muted-foreground">
            La fachada se arma con la geometría del edificio (cuerpos y niveles), que aún no se ha cargado.
            Mientras tanto, las unidades están en el inventario
            {proyecto.mosaicoRuta ? " y en la foto del mosaico" : ""}.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={`/proyectos/${proyectoId}/inventario`}
              className="inline-flex min-h-9 items-center rounded-[6px] border border-border bg-elevated px-3 text-dato font-medium transition-colors hover:bg-muted"
            >
              Ir al inventario
            </Link>
            {proyecto.mosaicoRuta && (
              <Link
                href={`/proyectos/${proyectoId}/mosaico`}
                className="inline-flex min-h-9 items-center rounded-[6px] border border-border bg-elevated px-3 text-dato font-medium transition-colors hover:bg-muted"
              >
                Ver el mosaico
              </Link>
            )}
          </div>
        </section>
      </div>
    );
  }

  const { fachada, unidades, cruce } = datos;
  const inventario = await inventarioDelProyecto(alcance, proyectoId);

  // Medios: rutas relativas de la geometría → ruta en el bucket (revalidada) → URL firmada.
  const medios = fachada.geometria.medios;
  const fuentes = [
    ...(medios?.portada ? [{ ruta: medios.portada, pie: "Portada" }] : []),
    ...(medios?.galeria ?? []).map((g) => ({ ruta: g.ruta, pie: g.pie })),
    ...(medios?.vistas ?? []).map((v) => ({ ruta: v.ruta, pie: v.pie ?? v.hacia })),
  ].flatMap((m) => {
    const enBucket = rutaDeMedioEnBucket(proyectoId, m.ruta);
    return enBucket ? [{ enBucket, pie: m.pie }] : [];
  })
    // La portada puede ser el mismo archivo que una vista: se muestra una sola vez
    // (dos iguales daban la misma URL firmada y React avisaba de llaves repetidas).
    .filter((f, i, todas) => todas.findIndex((g) => g.enBucket === f.enBucket) === i);
  const firmas = await firmarRutas(fuentes.map((f) => f.enBucket));
  const imagenes = fuentes.flatMap((f) => (firmas[f.enBucket] ? [{ url: firmas[f.enBucket]!, pie: f.pie }] : []));

  // `?unidad=<clave>` (la ficha de unidad enlaza aquí): se normaliza y se empareja con una
  // unidad QUE TENGA LUGAR en la geometría. Una clave que no existe no se avisa: no pasa nada.
  const pedida = typeof unidadPedida === "string" ? normalizarClave(unidadPedida) : null;
  const claveInicial =
    pedida === null || pedida === ""
      ? null
      : (unidades.find((u) => u.lugar !== null && u.clave !== null && normalizarClave(u.clave) === pedida)?.clave ?? null);

  const hayAviso = cruce.sin_lugar.length + cruce.sin_unidad.length + cruce.repetidas.length > 0;

  return (
    <div className="space-y-4">
      {encabezado}

      {inventario && <BandaTotales inventario={inventario} />}

      {hayAviso && (
        <aside aria-label="Claves que no cuadran" className="rounded-card border border-border bg-elevated px-4 py-3 text-nota text-muted-foreground">
          <p className="font-medium text-foreground">Algunas claves no cuadran entre la geometría y el inventario</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {cruce.sin_lugar.length > 0 && (
              <li>Sin lugar en la fachada (no se dibujan): {cruce.sin_lugar.join(", ")}</li>
            )}
            {cruce.sin_unidad.length > 0 && (
              <li>Lugar sin unidad en el inventario: {cruce.sin_unidad.join(", ")}</li>
            )}
            {cruce.repetidas.length > 0 && (
              <li>Claves repetidas en el inventario (se dibuja una): {cruce.repetidas.join(", ")}</li>
            )}
          </ul>
        </aside>
      )}

      <FachadaComercial
        key={claveInicial ?? ""}
        proyectoId={proyectoId}
        geometria={fachada.geometria}
        unidades={unidades}
        claveInicial={claveInicial}
      />

      {imagenes.length > 0 && (
        <section aria-label="Vistas del proyecto" className="space-y-2">
          <h2 className="text-micro font-semibold uppercase tracking-[.08em] text-primary">Vistas</h2>
          <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(16rem,1fr))]">
            {imagenes.map((m) => (
              <li key={m.url}>
                <figure className="m-0 space-y-1">
                  {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada de Supabase Storage (bucket privado); next/image necesitaría remotePatterns */}
                  <img src={m.url} alt={m.pie ?? "Vista del proyecto"} loading="lazy" className="h-auto w-full rounded-card border" />
                  {m.pie && <figcaption className="text-nota text-muted-foreground">{m.pie}</figcaption>}
                </figure>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
