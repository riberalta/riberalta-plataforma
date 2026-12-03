"use client";

import { usePathname } from "next/navigation";
import { proyectoDeRuta } from "@/lib/proyecto-en-ruta";

/**
 * El proyecto que se está viendo, leído de la URL **en el cliente** — task 050.
 *
 * `app/(protegido)/layout.tsx` decide el proyecto activo con la URL de la
 * petición (`x-proyecto-id-actual`), pero un layout de App Router **no se
 * vuelve a renderizar en una navegación del lado del cliente**: se queda con
 * el proyecto de la primera carga. Alex lo vio así: con San Jerónimo
 * seleccionado entró a Rancho Las Águilas por un enlace, abrió una unidad,
 * picó "Resumen" en el menú… y aterrizó en San Jerónimo.
 *
 * El menú y el selector usan este hook para seguir a la URL viva. No es una
 * frontera de acceso: cada página sigue comprobando su alcance.
 */
export function useProyectoDeLaUrl(): string | null {
  return proyectoDeRuta(usePathname());
}
