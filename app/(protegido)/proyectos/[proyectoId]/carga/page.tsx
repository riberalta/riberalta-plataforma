import { notFound } from "next/navigation";
import { SeccionDocumentos } from "@/components/carga/seccion-documentos";
import { LecturasRecientes } from "@/components/carga/lecturas-recientes";
import { TablaCorridasRecientes } from "@/components/carga/tabla-corridas-recientes";
import { TarjetaSubirDocumento } from "@/components/carga/tarjeta-subir-documento";
import { TarjetaModulo } from "@/components/carga/tarjeta-modulo";
import { INFO_MODULOS_CARGA, ultimaCorridaPorModulo } from "@/lib/carga";
import { puedeOperar } from "@/lib/permisos";
import { documentosDeProyecto } from "@/lib/queries/documentos";
import { corridasRecientes } from "@/lib/queries/ingesta";
import { licenciasDeProyectos } from "@/lib/queries/lectura";
import { contratosDelProyecto } from "@/lib/queries/obra";
import { proyectosVisibles, usuariosDeLaOrganizacion } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * La zona de carga — task 009 §9, task 022 B.3.
 *
 * Server Component de punta a punta para el esqueleto de la página: las
 * tarjetas y la tabla arrancan con lo que ya hay en la base. La vida
 * después de eso —subir, ver una corrida avanzar, los diálogos— vive dentro
 * de cada `TarjetaModulo`, que es cliente.
 */
export default async function PaginaCarga({
  params,
}: {
  params: Promise<{ proyectoId: string }>;
}) {
  const { proyectoId } = await params;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  // Mismas tres capas que el resto del producto (task 019 §5): el menú no
  // ofrece este enlace a quien no opera, esto corta a quien pegue la URL, y
  // `lib/db/alcance.ts` corta los datos. 404 y no "sin permiso": para quien
  // no alcanza el proyecto, la página no existe.
  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  // Task 060: el segundo riel (Documentos) necesita a qué ligar cada PDF —
  // licencias, contratos de obra, responsables— y lo que ya entró. Todo en la
  // misma vuelta que las corridas. Task 063: ya no consulta unidades, la
  // tarjeta de contrato de venta se quitó.
  const opera = puedeOperar(proyecto.rolProyecto, usuario.rol);
  // Quien no opera (viewer, inversionista) ve la página en solo lectura: no se
  // le consultan ni los contratos de obra (contratistas y montos, task 020:
  // personal interno) ni la nómina de la organización. Las tarjetas se pintan
  // apagadas con esas listas vacías.
  const [corridas, licencias, contratos, usuarios, documentos] =
    await Promise.all([
      corridasRecientes(alcance, proyectoId),
      opera ? licenciasDeProyectos(alcance, [proyectoId]) : Promise.resolve([]),
      opera ? contratosDelProyecto(alcance, proyectoId) : Promise.resolve([]),
      opera ? usuariosDeLaOrganizacion(alcance) : Promise.resolve([]),
      opera ? documentosDeProyecto(alcance, proyectoId) : Promise.resolve([]),
    ]);
  // Las lecturas de documentos (task 062) tienen su propia lista: no son "la
  // última corrida" de ningún módulo de Excel.
  const ultimaPorModulo = ultimaCorridaPorModulo(corridas.filter((c) => c.modo !== "documento"));
  // Task 063: solo los módulos con perfil de ingesta. Los apagados (plan de
  // pagos y terreno van por "Subir documento"; inventario, obra y capital sin
  // perfil) no se pintan. Siguen en la lista para nombrar corridas viejas.
  const modulosActivos = INFO_MODULOS_CARGA.filter((m) => m.disponible);
  const usuariosActivos = usuarios.filter((u) => u.activo);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-seccion font-semibold">Carga</h1>
        <p className="text-nota text-muted-foreground">
          {proyecto.nombre} · sube el archivo de cada módulo tal como lo
          tienes.
        </p>
      </div>

      {/*
        Task 062: el riel que lee. Arriba de todo porque es por donde entran
        contratos de venta, de obra y terreno en cualquier formato; los dos
        rieles de abajo siguen igual.
      */}
      <section className="space-y-4">
        <div>
          <h2 className="text-titulo font-semibold">Documentos que lee el agente</h2>
          <p className="text-nota text-muted-foreground">
            Sube el documento; revisa lo que entendió y cómo cambia la base; confirma.
          </p>
        </div>
        <TarjetaSubirDocumento proyectoId={proyectoId} puedeOperar={opera} />
        {opera && (
          <LecturasRecientes
            proyectoId={proyectoId}
            corridas={corridas.filter((c) => c.modo === "documento")}
          />
        )}
      </section>

      {/*
        Dos rieles en la misma pantalla (task 060 §3.1): "Archivos de datos"
        pasa por la ingesta; "Documentos" solo sube y liga. Cada uno con su
        subtítulo para que una corrida y un contrato no se confundan.
      */}
      <section className="space-y-4">
        <div>
          <h2 className="text-titulo font-semibold">Archivos de datos</h2>
          <p className="text-nota text-muted-foreground">
            Excel por módulo: se extrae, se revisa y se promueve como corrida.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {modulosActivos.map((info) => (
            <TarjetaModulo
              key={info.modulo}
              proyectoId={proyectoId}
              info={info}
              corridaInicial={ultimaPorModulo.get(info.modulo) ?? null}
              puedeOperar={opera}
            />
          ))}
        </div>
      </section>

      <SeccionDocumentos
        proyectoId={proyectoId}
        licencias={licencias}
        contratos={contratos}
        usuarios={usuariosActivos}
        documentos={documentos}
        puedeOperar={opera}
      />

      <div>
        <h2 className="text-titulo font-semibold">Corridas recientes</h2>
        {/*
          Sin esta condición, un proyecto sin corridas mostraba "Las últimas
          0 corridas..." justo encima de "Todavía no hay corridas" — dos
          formas de decir lo mismo, una de ellas rara. Visto en vivo contra
          producción (Ahuehuetes, cero corridas) al verificar B.3-B.5.
        */}
        {corridas.length > 0 && (
          <p className="mb-2 text-nota text-muted-foreground">
            Las últimas {corridas.length === 20 ? "20" : corridas.length}{" "}
            corridas de este proyecto, de todos los módulos.
          </p>
        )}
        <TablaCorridasRecientes proyectoId={proyectoId} corridas={corridas} puedeOperar={opera} />
      </div>
    </div>
  );
}
