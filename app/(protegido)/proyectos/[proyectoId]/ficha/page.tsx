import Link from "next/link";
import { notFound } from "next/navigation";
import { CambiarEstatus } from "@/components/proyectos-nuevos/cambiar-estatus";
import { DatoDeFicha } from "@/components/proyectos-nuevos/dato-de-ficha";
import { LectorDeDocumentos } from "@/components/proyectos-nuevos/lector-de-documentos";
import { Alerta } from "@/components/ui/alerta";
import { Badge } from "@/components/ui/badge";
import { formatoFecha } from "@/lib/formato";
import { organizacionPermiteEditar, puedeAdministrar } from "@/lib/permisos";
import { CAMPOS_FICHA, GRUPOS_FICHA, type GrupoDeFicha } from "@/lib/proyectos-nuevos/ficha";
import { loQueFalta } from "@/lib/proyectos-nuevos/lo-que-falta";
import { ETIQUETA_ESTATUS } from "@/lib/proyectos-nuevos/pipeline";
import { inventarioDeProyectos, proyectosConEgresos } from "@/lib/queries/lectura";
import { documentosDeFicha, fichaVigente, historialDeEstatus } from "@/lib/queries/proyectos-nuevos";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * La ficha del proyecto — task 065 §3.3–3.5. Lo que se sabe del proyecto,
 * cada dato con su origen (regla 3), lo que falta para completarlo, el
 * estatus de pipeline y la lectura de documentos que propone datos nuevos.
 *
 * `maxDuration`: la lectura de un escaneo (transcribir + extraer) corre en la
 * Server Action que se invoca desde esta página, y puede pasar del minuto.
 */
export const maxDuration = 300;

const ORDEN_GRUPOS: readonly GrupoDeFicha[] = ["ubicacion", "producto", "dinero", "fechas", "equipo"];

export default async function PaginaFicha({
  params,
  searchParams,
}: {
  params: Promise<{ proyectoId: string }>;
  searchParams: Promise<{ nuevo?: string }>;
}) {
  const { proyectoId } = await params;
  const { nuevo } = await searchParams;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyecto = (await proyectosVisibles(alcance)).find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const administra = puedeAdministrar(usuario.rol);
  // Un proyecto de pipeline solo lo ve quien administra (task 065 §5).
  if (proyecto.estatusPipeline !== "activo" && !administra) notFound();
  const edita = organizacionPermiteEditar(usuario.rol);

  const [ficha, documentos, historial, inventario, conEgresos] = await Promise.all([
    fichaVigente(alcance, proyectoId),
    edita ? documentosDeFicha(alcance, proyectoId) : Promise.resolve([]),
    historialDeEstatus(alcance, proyectoId),
    inventarioDeProyectos(alcance, [proyectoId]),
    proyectosConEgresos(alcance, [proyectoId]),
  ]);
  const porCampo = new Map(ficha.map((d) => [d.campo, d]));
  const pendientes = loQueFalta({
    hayModeloFinanciero: conEgresos.has(proyectoId),
    hayUnidades: (inventario[0]?.unidades_venta ?? 0) > 0,
    hayPortada: proyecto.portadaRuta !== null,
    camposDeFicha: new Set(porCampo.keys()),
  });
  const base = `/proyectos/${proyectoId}`;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-micro font-medium uppercase tracking-[.28em] text-primary">Ficha del proyecto</p>
          <h1 className="mt-2 font-display text-[2.2rem] font-medium leading-none">{proyecto.nombre}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-nota text-muted-foreground">
            <Badge
              texto={ETIQUETA_ESTATUS[proyecto.estatusPipeline]}
              variante={proyecto.estatusPipeline === "activo" ? "vigente" : proyecto.estatusPipeline === "descartado" ? "disponible" : "revision"}
            />
            {proyecto.ubicacion && <span>{proyecto.ubicacion}</span>}
            {proyecto.motivoEstatus && <span>· {proyecto.motivoEstatus}</span>}
          </div>
        </div>
        {administra && (
          <CambiarEstatus proyectoId={proyectoId} actual={proyecto.estatusPipeline} />
        )}
      </div>

      {nuevo === "1" && (
        <Alerta
          variante="ok"
          titulo="Proyecto creado"
          texto="Ahora sube lo que tengas del proyecto (presentación, proforma, term sheet, notas) en «Leer documentos» y confirma los datos que propone. El Modelo Financiero de 14 pestañas va en Carga."
        />
      )}

      {pendientes.length > 0 && (
        <section aria-labelledby="falta" className="space-y-3">
          <h2 id="falta" className="text-titulo font-semibold">
            Lo que falta
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {pendientes.map((p) => (
              <li key={p.clave} className="rounded-card border bg-card p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-medium">
                    {p.titulo}
                    {p.opcional && <span className="ml-2 text-micro text-muted-foreground">opcional</span>}
                  </p>
                  {p.donde !== "ficha" && edita && (
                    <Link href={`${base}/${p.donde}`} className="text-nota text-primary underline underline-offset-2 hover:no-underline">
                      {p.donde === "carga" ? "Ir a Carga" : "Subir portada"}
                    </Link>
                  )}
                </div>
                <p className="text-nota text-muted-foreground">{p.consecuencia}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {edita && (
        <LectorDeDocumentos
          proyectoId={proyectoId}
          documentos={documentos.map((d) => ({ id: d.id, nombreArchivo: d.nombreArchivo, subidoEn: d.subidoEn }))}
          vigente={ficha.map((d) => [d.campo, d.valor] as [string, string | null])}
        />
      )}

      <section aria-labelledby="datos" className="space-y-4">
        <div>
          <h2 id="datos" className="text-titulo font-semibold">
            Datos del proyecto
          </h2>
          <p className="text-nota text-muted-foreground">
            Cada dato dice de dónde salió. Corregir uno guarda un renglón nuevo; el anterior queda en la historia.
          </p>
        </div>
        {ORDEN_GRUPOS.map((grupo) => (
          <div key={grupo} className="rounded-card border bg-card">
            <h3 className="border-b px-4 py-2 text-micro font-medium uppercase tracking-[.08em] text-muted-foreground">
              {GRUPOS_FICHA[grupo]}
            </h3>
            <dl className="divide-y">
              {CAMPOS_FICHA.filter((c) => c.grupo === grupo).map((c) => (
                <DatoDeFicha key={c.campo} proyectoId={proyectoId} definicion={c} dato={porCampo.get(c.campo) ?? null} edita={edita} />
              ))}
            </dl>
          </div>
        ))}
      </section>

      {historial.length > 0 && (
        <section aria-labelledby="historial" className="space-y-2">
          <h2 id="historial" className="text-titulo font-semibold">
            Historia del estatus
          </h2>
          <ol className="space-y-1 text-nota">
            {historial.map((h) => (
              <li key={h.id} className="text-muted-foreground">
                <span className="tabular-nums">{formatoFecha(h.creadoEn.slice(0, 10))}</span> ·{" "}
                {h.de ? `${ETIQUETA_ESTATUS[h.de]} → ` : "Alta como "}
                <span className="font-medium text-foreground">{ETIQUETA_ESTATUS[h.a]}</span>
                {h.motivo ? ` — ${h.motivo}` : ""}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
