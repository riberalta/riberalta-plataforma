import { Marca } from "@/components/chrome/marca";
import { Menu } from "@/components/chrome/menu";
import type { GrupoNavegacion } from "@/lib/navegacion";

/**
 * La barra lateral de escritorio. Bajo 1024 px se oculta y su lugar lo toma
 * `MenuMovil`, que vive dentro del encabezado.
 *
 * Task 053: una sola marca (el logotipo de Riberalta) en un bloque de la misma
 * altura que el encabezado (`h-[4.5rem]` en los dos), con el mismo margen
 * horizontal que el menú, para que las líneas y los bordes izquierdos
 * coincidan. Fondo de travertino de Higgsfield bajo un velo (`.barra-premium`).
 */
export function BarraLateral({
  grupos,
  gruposPorProyecto,
}: {
  organizacion: string;
  grupos: GrupoNavegacion[];
  gruposPorProyecto?: Record<string, GrupoNavegacion[]>;
}) {
  return (
    <aside className="barra-premium sticky top-0 hidden h-screen w-60 shrink-0 border-r lg:flex lg:flex-col">
      <div className="flex h-[4.5rem] shrink-0 items-center border-b px-6">
        <Marca />
      </div>
      <div className="flex-1 overflow-y-auto">
        <Menu grupos={grupos} gruposPorProyecto={gruposPorProyecto} />
      </div>
    </aside>
  );
}
