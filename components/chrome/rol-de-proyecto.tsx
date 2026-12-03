"use client";

import { useProyectoDeLaUrl } from "@/lib/cliente/proyecto-de-la-url";

/**
 * El rol del usuario en el proyecto que se está viendo — task 050. Vive en el
 * pie, que arma el layout una sola vez; sin esto mostraba el rol del proyecto
 * de la primera carga aunque se navegara a otro.
 */
export function RolDeProyecto({
  rolDelLayout,
  rolPorProyecto,
}: {
  rolDelLayout?: string;
  rolPorProyecto?: Record<string, string>;
}) {
  const proyecto = useProyectoDeLaUrl();
  const rol = (proyecto && rolPorProyecto?.[proyecto]) || rolDelLayout;
  return <>{rol ? ` · ${rol}` : " · sin proyecto"}</>;
}
