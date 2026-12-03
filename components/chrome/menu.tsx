"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconoMenu } from "@/components/chrome/iconos-menu";
import { useProyectoDeLaUrl } from "@/lib/cliente/proyecto-de-la-url";
import { cn } from "@/lib/cn";
import type { GrupoNavegacion } from "@/lib/navegacion";

/**
 * Pantallas ya construidas y navegables. Puramente presentacional —resalta en
 * el menú qué explorar en una demo— y no toca autorización: el menú no es la
 * frontera, RLS y la comprobación de cada página lo son.
 *
 * Súmale la etiqueta aquí el mismo día que su pantalla quede lista.
 */
const PANTALLAS_LISTAS = new Set([
  // Task 053: Carga salía gris, como deshabilitada, siendo la pantalla de
  // trabajo diario de quien opera.
  "Carga",
  "Resumen",
  "Asistente",
  "Proforma",
  "Inventario",
  "Cobranza",
  "Egresos",
  "Flujo",
  "Tesorería",
  "Capital",
  "Licencias",
  "Obra",
  "Trazabilidad",
  "Equipo",
  "Catálogos",
  "Instrucciones del asistente",
]);

/**
 * La lista de enlaces. La comparten la barra lateral de escritorio y el
 * desplegable móvil, para que no existan dos menús que puedan divergir.
 */
export function Menu({
  grupos: gruposDelLayout,
  gruposPorProyecto,
  onNavegar,
}: {
  grupos: GrupoNavegacion[];
  /** Task 050: el menú de cada proyecto visible; se usa el de la URL viva. */
  gruposPorProyecto?: Record<string, GrupoNavegacion[]>;
  /** Lo usa el desplegable móvil para cerrarse al navegar. */
  onNavegar?: () => void;
}) {
  // Task 050: el menú es el del proyecto de la URL viva —enlaces y permisos—,
  // no el del proyecto con que se armó el layout (que no se re-renderiza al
  // navegar en el cliente). Fuera de un proyecto, el del layout.
  const proyectoDeLaUrl = useProyectoDeLaUrl();
  const ruta = usePathname();
  const grupos = (proyectoDeLaUrl && gruposPorProyecto?.[proyectoDeLaUrl]) || gruposDelLayout;
  // El href más largo que sea prefijo de la ruta es el activo: así
  // `/proyectos/<id>` (Resumen) no se queda encendido en `/proyectos/<id>/egresos`.
  const activo = grupos
    .flatMap((grupo) => grupo.items.map((item) => item.href))
    .filter((href) => ruta === href || ruta.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
  return (
    <nav className="space-y-6 px-4 py-5">
      {grupos.map((grupo) => (
        <section key={grupo.etiqueta}>
          <h2 className="mb-2 px-2 text-micro font-semibold tracking-[.22em] text-muted-foreground">
            {grupo.etiqueta}
          </h2>
          <ul className="space-y-0.5">
            {grupo.items.map((item) => {
              const lista = PANTALLAS_LISTAS.has(item.etiqueta);
              const esActivo = item.href === activo;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavegar}
                    aria-current={esActivo ? "page" : undefined}
                    className={cn(
                      "enlace-menu group flex items-center gap-3 rounded-[8px] px-2 py-[7px] text-dato",
                      esActivo
                        ? "bg-primary/10 font-semibold text-foreground"
                        : lista
                          ? "font-medium text-foreground/80 hover:bg-elevated hover:text-foreground"
                          : "text-muted-foreground hover:bg-elevated hover:text-foreground",
                    )}
                  >
                    <IconoMenu
                      etiqueta={item.etiqueta}
                      className={cn(
                        "size-4 shrink-0 transition-colors",
                        esActivo ? "text-primary" : "text-muted-foreground group-hover:text-primary",
                      )}
                    />
                    {/* Task 044: con la barra a w-52 las etiquetas largas ("Instrucciones del asistente") parten en dos líneas apretadas. */}
                    <span className="flex-1 leading-tight">{item.etiqueta}</span>
                    {/* Un contador en cero no llega hasta aquí: se omite en navegacion.ts */}
                    {item.contador ? (
                      <span className="num text-micro">{item.contador}</span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
