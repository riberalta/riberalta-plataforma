export function Encabezado({
  titulo,
  menu,
  children,
}: {
  /**
   * Task 053: ya no es "Riberalta AI" (la marca vive solo en la barra
   * lateral), sino dónde estás — `ProyectoEnEncabezado`. Desde el task 033 §6
   * el nombre del proyecto tampoco se repite en cada página: aquí es contexto.
   */
  titulo: React.ReactNode;
  /** Se muestra a la izquierda del título. Es el menú móvil. */
  menu?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-[4.5rem] items-center justify-between gap-4 border-b bg-card/80 px-4 backdrop-blur-xl lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        {menu}
        {titulo}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </header>
  );
}
