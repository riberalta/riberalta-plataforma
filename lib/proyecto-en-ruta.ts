/**
 * El proyecto de una ruta `/proyectos/<uuid>(/…)?` — puro, sin dependencias
 * (task 050). Lo usan el menú, el selector y el pie vía
 * `lib/cliente/proyecto-de-la-url.ts`; lo prueba `pruebas:redireccion`.
 */
const RUTA_PROYECTO = /^\/proyectos\/([0-9a-fA-F-]{36})(?:\/|$)/;

export function proyectoDeRuta(pathname: string | null | undefined): string | null {
  return pathname?.match(RUTA_PROYECTO)?.[1] ?? null;
}
