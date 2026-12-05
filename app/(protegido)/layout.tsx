import { cookies, headers } from "next/headers";
import {
  AlternarModo,
  BarraLateral,
  Encabezado,
  MenuMovil,
  PieDeBarra,
  SelectorProyecto,
} from "@/components/chrome";
import { ProyectoEnEncabezado } from "@/components/chrome/proyecto-en-encabezado";
import { navegacionPara } from "@/lib/navegacion";
import { proyectosConFachada } from "@/lib/queries/fachada";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

export default async function LayoutProtegido({
  children,
}: {
  children: React.ReactNode;
}) {
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);
  const almacen = await cookies();
  const cabeceras = await headers();

  // 🚨 La URL manda sobre la cookie — corregido el 2-sep-2026, task 022.
  // Este layout está por encima de `proyectos/[proyectoId]`, así que Next no
  // le pasa ese `params`; `x-proyecto-id-actual` lo pone
  // `lib/supabase/middleware.ts` leyendo la misma URL que ya sirvió la
  // página. Sin esto, una sesión sin la cookie `proyecto` (nueva, o llegada
  // por liga directa a un proyecto distinto al último elegido) mostraba el
  // encabezado y TODA la navegación lateral del primer proyecto visible,
  // mientras la página central sí mostraba el proyecto correcto —el usuario
  // podía terminar en los egresos de otro proyecto con un clic, sin darse
  // cuenta. La cookie sigue siendo el candidato para páginas sin proyecto en
  // la URL (`/proyectos`, `/organizacion/equipo`, `/organizacion/catalogos`
  // — task 013 §3 corrigió esta nota el 2-sep-2026: decía `/equipo` y
  // `/catalogos` a secas, que nunca coincidió con lo que ya usa
  // `lib/navegacion.ts`). Un id ajeno, de la URL o de la cookie, se ignora y
  // cae al primero visible.
  const proyectoDeLaUrl = cabeceras.get("x-proyecto-id-actual");
  const preferido = almacen.get("proyecto")?.value;
  const activo =
    proyectos.find((proyecto) => proyecto.id === proyectoDeLaUrl) ??
    proyectos.find((proyecto) => proyecto.id === preferido) ??
    proyectos[0];

  // Task 066: "Fachada" solo aparece en los proyectos que tienen geometría.
  const conFachada = await proyectosConFachada(alcance);

  const grupos = activo
    ? navegacionPara(activo.id, activo.rolProyecto, usuario.rol, {}, { fachada: conFachada.has(activo.id) })
    : [];
  // Task 050: este layout NO se vuelve a renderizar al navegar en el cliente,
  // así que se arma el menú (y el rol) de cada proyecto visible y el cliente
  // escoge el de la URL viva. Cada proyecto es independiente: su menú, su rol.
  const gruposPorProyecto = Object.fromEntries(
    proyectos.map((p) => [
      p.id,
      navegacionPara(p.id, p.rolProyecto, usuario.rol, {}, { fachada: conFachada.has(p.id) }),
    ]),
  );
  const rolPorProyecto = Object.fromEntries(proyectos.map((p) => [p.id, p.rolProyecto]));

  const modo = almacen.get("modo")?.value === "light" ? "light" : "dark";

  return (
    <div className="fondo-reticula flex min-h-screen bg-background">
      <BarraLateral
        organizacion={usuario.organizacionNombre}
        grupos={grupos}
        gruposPorProyecto={gruposPorProyecto}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Encabezado
          titulo={
            <ProyectoEnEncabezado
              organizacion={usuario.organizacionNombre}
              proyectos={proyectos.map(({ id, nombre }) => ({ id, nombre }))}
            />
          }
          menu={<MenuMovil grupos={grupos} gruposPorProyecto={gruposPorProyecto} />}
        >
          {proyectos.length > 1 && (
            <SelectorProyecto proyectos={proyectos} proyectoActual={activo?.id} />
          )}
          <AlternarModo modoInicial={modo} />
        </Encabezado>

        <main className="mx-auto w-full max-w-[90rem] flex-1 px-4 py-6 lg:px-10 lg:py-8">
          {children}
        </main>

        <PieDeBarra
          nombre={usuario.nombre}
          rolOrganizacion={usuario.rol}
          rolProyecto={activo?.rolProyecto}
          rolPorProyecto={rolPorProyecto}
        />
      </div>
    </div>
  );
}
