import Link from "next/link";
import { esFiltroPipeline, ListaPipeline } from "@/components/proyectos/lista-pipeline";
import { PestanasPortafolio } from "@/components/proyectos/pestanas-portafolio";
import { TarjetaProyecto } from "@/components/proyectos/tarjeta-proyecto";
import { TarjetaProyectoVacia } from "@/components/proyectos/tarjeta-proyecto-vacia";
import { Alerta } from "@/components/ui/alerta";
import { puedeAdministrar, puedeOperar } from "@/lib/permisos";
import {
  inventarioDeProyectos,
  licenciasDeProyectos,
  proyectosConEgresos,
  valorDeProyectos,
  type InventarioProyecto,
  type LicenciaConAlerta,
  type ValorProyecto,
} from "@/lib/queries/lectura";
import { firmarRutas } from "@/lib/firmas-de-imagen";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * El portafolio es un selector con KPIs por tarjeta, no una consolidación de
 * los 28 proyectos: no hay fila de totales, y es una ausencia deliberada
 * (`wireframe.md` §5).
 */
export default async function PaginaPortafolio({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string; estatus?: string }>;
}) {
  const { perfil: usuario, alcance } = await requiereSesion();
  const parametros = await searchParams;
  const todos = await proyectosVisibles(alcance);
  const administra = puedeAdministrar(usuario.rol);

  // Task 065: el portafolio es lo activo. Prospectos, en pausa y descartados
  // viven en Pipeline, y solo los ve quien administra — un inversionista o un
  // usuario con proyectos asignados nunca ve el pipeline.
  const proyectos = todos.filter((p) => p.estatusPipeline === "activo");
  const enPipeline = administra ? todos.filter((p) => p.estatusPipeline !== "activo") : [];
  const vista = administra && parametros.vista === "pipeline" ? "pipeline" : "portafolio";

  const nuevo = administra ? (
    <Link
      href="/proyectos/nuevo"
      className="inline-flex min-h-9 items-center justify-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
    >
      + Nuevo proyecto
    </Link>
  ) : null;
  const pestanas = administra ? (
    <PestanasPortafolio vista={vista} activos={proyectos.length} enPipeline={enPipeline.length} />
  ) : null;

  if (vista === "pipeline") {
    return (
      <div className="space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-micro font-medium uppercase tracking-[.28em] text-primary">Underwriting</p>
            <h1 className="mt-2 font-display text-[2.4rem] font-medium leading-none">Pipeline</h1>
            <p className="mt-3 text-nota text-muted-foreground">
              Terrenos y negocios en evaluación, en pausa o descartados. No suman al portafolio.
            </p>
          </div>
          {nuevo}
        </div>
        {pestanas}
        <ListaPipeline proyectos={enPipeline} filtro={esFiltroPipeline(parametros.estatus) ? parametros.estatus : "todos"} />
      </div>
    );
  }

  // Task 049: las portadas se firman aquí en una llamada, no una ruta por imagen.
  const portadas = await firmarRutas(proyectos.map((p) => p.portadaRuta));

  if (!proyectos.length) {
    return (
      <div className="space-y-6">
        <div className="flex items-end justify-between gap-4">
          <h1 className="text-seccion font-semibold">Proyectos</h1>
          {nuevo}
        </div>
        {pestanas}
        <Alerta
          titulo={
            puedeAdministrar(usuario.rol)
              ? "Todavía no hay proyectos en esta organización"
              : "No tienes acceso a ningún proyecto todavía"
          }
          texto={
            puedeAdministrar(usuario.rol)
              ? "Da de alta el primero para empezar a cargar datos."
              : "Pídele a la dirección que te asigne uno."
          }
        />
      </div>
    );
  }

  const ids = proyectos.map((p) => p.id);
  let valores: ValorProyecto[] = [];
  let inventarios: InventarioProyecto[] = [];
  let conEgresos = new Set<string>();
  let licencias: LicenciaConAlerta[] = [];
  let fallo = false;

  try {
    [valores, inventarios, conEgresos, licencias] = await Promise.all([
      valorDeProyectos(alcance, ids),
      inventarioDeProyectos(alcance, ids),
      proyectosConEgresos(alcance, ids),
      licenciasDeProyectos(alcance, ids),
    ]);
  } catch (error) {
    // Se registra antes de degradar: sin esto, una vista que deja de
    // responder en producción es indiagnosticable — la pantalla se ve
    // "vacía" y nadie sabe por qué.
    console.error("Fallo al consultar las cifras del portafolio:", error);
    fallo = true;
  }

  const valorPorProyecto = new Map(valores.map((v) => [v.proyecto_id, v]));
  const inventarioPorProyecto = new Map(
    inventarios.map((i) => [i.proyecto_id, i]),
  );
  // Agrupa, no suma: cada proyecto puede traer varias licencias y
  // `licenciasDeProyectos()` las devuelve todas juntas en un solo arreglo.
  const licenciasPorProyecto = new Map<string, LicenciaConAlerta[]>();
  for (const licencia of licencias) {
    const lista = licenciasPorProyecto.get(licencia.proyecto_id) ?? [];
    licenciasPorProyecto.set(licencia.proyecto_id, [...lista, licencia]);
  }

  return (
    <div className="space-y-8">
      {/* Task 053: banda con el plano arquitectónico de Higgsfield. */}
      <div className="relative isolate flex items-end justify-between gap-4 overflow-hidden rounded-card border bg-card px-6 py-8 sm:px-8 sm:py-10">
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[url('/texturas/plano.webp')] bg-cover bg-right opacity-70 [mask-image:linear-gradient(90deg,transparent_15%,#000_70%)] [[data-mode=light]_&]:opacity-25"
        />
        <div>
          <p className="text-micro font-medium uppercase tracking-[.28em] text-primary">
            Portafolio
          </p>
          <h1 className="mt-2 font-display text-[2.4rem] font-medium leading-none sm:text-[2.8rem]">
            Proyectos
          </h1>
          {/* El conteo solo se afirma cuando se pudo consultar. Bajo `fallo`
              diría "0 de 28 con datos cargados", que es una aseveración sobre
              el estado de la base derivada de un fallo de red. */}
          {!fallo && (
            <p className="mt-3 text-nota text-muted-foreground">
              {valorPorProyecto.size} de {proyectos.length} con datos cargados
            </p>
          )}
        </div>

        {nuevo}
      </div>

      {pestanas}

      {fallo && (
        <Alerta
          variante="crit"
          titulo="No se pudieron cargar las cifras del portafolio"
          texto="La lista de proyectos sí llegó; algo falló al consultar sus cifras. Intenta de nuevo en un momento."
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {proyectos.map((proyecto) => {
          const valor = valorPorProyecto.get(proyecto.id);
          const inventario = inventarioPorProyecto.get(proyecto.id);

          if (!valor || !inventario) {
            return (
              <TarjetaProyectoVacia
                key={proyecto.id}
                proyecto={proyecto}
                puedeCargar={puedeOperar(proyecto.rolProyecto, usuario.rol)}
                // Un error de consulta no es un proyecto sin datos. Sin esta
                // distinción, un fallo de red se renderiza 28 veces como
                // "este proyecto todavía no tiene ingesta".
                fallo={fallo}
                hayEgresos={conEgresos.has(proyecto.id)}
              />
            );
          }

          return (
            <TarjetaProyecto
              key={proyecto.id}
              proyecto={proyecto}
              portadaUrl={proyecto.portadaRuta ? portadas[proyecto.portadaRuta] : undefined}
              valor={valor}
              inventario={inventario}
              licencias={licenciasPorProyecto.get(proyecto.id) ?? []}
            />
          );
        })}
      </div>
    </div>
  );
}
