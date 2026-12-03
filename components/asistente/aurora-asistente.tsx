/**
 * El resplandor de fondo del asistente — task 048. Puro CSS (`.aurora-asistente`
 * en `app/globals.css`): tres degradados radiales difuminados, azul/teal
 * fundidos con el oro de la marca. Decorativo: `aria-hidden`, sin puntero, y
 * la deriva lenta solo corre con `motion-safe` (respeta
 * `prefers-reduced-motion`).
 *
 * Vive dentro de un contenedor `relative isolate overflow-hidden`; el `-z-10`
 * lo deja detrás del contenido sin escaparse de esa sección.
 */
export function AuroraAsistente({ arriba }: { arriba: boolean }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div
        className={
          arriba
            ? "aurora-asistente absolute left-1/2 top-[8%] aspect-[16/9] w-[min(60rem,150%)] -translate-x-1/2 motion-safe:animate-aurora"
            : "aurora-asistente absolute bottom-[-30%] left-1/2 aspect-[16/9] w-[min(60rem,150%)] -translate-x-1/2 opacity-70 motion-safe:animate-aurora"
        }
      />
    </div>
  );
}
