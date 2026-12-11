"use client";

import { usePathname } from "next/navigation";
import { useProyectoDeLaUrl } from "@/lib/cliente/proyecto-de-la-url";

type ProyectoDelEncabezado = { id: string; nombre: string };

/** El nombre de cada sección, por el segmento de la ruta. */
const SECCIONES: Record<string, string> = {
  "": "Resumen",
  carga: "Carga",
  asistente: "Asistente",
  proforma: "Proforma",
  inventario: "Inventario",
  fachada: "Fachada",
  cobranza: "Cobranza",
  egresos: "Egresos",
  flujo: "Flujo",
  capital: "Capital",
  tesoreria: "Tesorería",
  licencias: "Licencias",
  obra: "Obra",
  trazabilidad: "Trazabilidad",
  equipo: "Equipo",
  catalogos: "Catálogos",
  "asistente-instrucciones": "Instrucciones del asistente",
};

/** `/proyectos/<id>/egresos/...` → "egresos"; `/organizacion/equipo` → "equipo". */
function segmentoDeSeccion(ruta: string): string | null {
  const proyecto = ruta.match(/^\/proyectos\/[0-9a-fA-F-]{36}(?:\/([a-z-]+))?/);
  if (proyecto) return proyecto[1] ?? "";
  const organizacion = ruta.match(/^\/organizacion\/([a-z-]+)/);
  return organizacion ? organizacion[1]! : null;
}

/**
 * Lo que dice el encabezado a la izquierda — task 053. Antes repetía "Riberalta
 * AI / Riberalta", lo mismo que la barra lateral. Ahora dice dónde estás: el
 * proyecto de la URL viva (el layout no se re-renderiza al navegar, task 050),
 * o "Portafolio" fuera de un proyecto. Antetítulo = proyecto (u
 * organización), título = sección, para no repetir el `h1` del Resumen.
 */
export function ProyectoEnEncabezado({
  proyectos,
  organizacion,
}: {
  proyectos: ProyectoDelEncabezado[];
  organizacion: string;
}) {
  const idDeLaUrl = useProyectoDeLaUrl();
  const ruta = usePathname();
  const proyecto = proyectos.find((p) => p.id === idDeLaUrl);
  const segmento = segmentoDeSeccion(ruta);
  const seccion = segmento === null ? "Portafolio" : (SECCIONES[segmento] ?? "");

  return (
    <div className="hidden min-w-0 sm:block">
      <p className="truncate text-micro font-medium uppercase tracking-[.24em] text-primary">
        {proyecto?.nombre ?? organizacion}
      </p>
      <p className="truncate font-display text-[1.3rem] font-medium leading-tight">
        {seccion}
      </p>
    </div>
  );
}
