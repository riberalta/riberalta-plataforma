/**
 * Task 053: un `template` se vuelve a montar en cada navegación (el layout
 * no), así que aquí vive la entrada escalonada del contenido de cada pantalla.
 * Solo CSS (`.entrada-pantalla` en `globals.css`), sin JavaScript de animación,
 * y se apaga con `prefers-reduced-motion`.
 */
export default function PlantillaProtegida({ children }: { children: React.ReactNode }) {
  return <div className="entrada-pantalla">{children}</div>;
}
