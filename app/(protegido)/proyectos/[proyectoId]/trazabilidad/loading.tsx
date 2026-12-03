export default function CargandoTrazabilidad() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="h-7 w-56 animate-pulse rounded bg-muted" />
        <div className="h-4 w-80 animate-pulse rounded bg-muted" />
      </div>

      {/* El encabezado con el conteo y el total. */}
      <div className="h-14 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />

      {/* Los 50 de una página, más el encabezado de la tabla: la altura que va a
          ocupar de verdad, para que el contenido no salte cuando llegue. */}
      <div className="space-y-px rounded-card border bg-card p-2 shadow-[var(--shadow)]">
        {Array.from({ length: 16 }, (_, indice) => (
          <div key={indice} className="h-9 animate-pulse rounded bg-muted" />
        ))}
      </div>
    </div>
  );
}
