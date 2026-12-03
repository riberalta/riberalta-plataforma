export default function CargandoCobranza() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="h-7 w-32 animate-pulse rounded bg-muted" />
        <div className="h-4 w-80 animate-pulse rounded bg-muted" />
      </div>

      {/* Banner, banda y filtros. */}
      <div className="h-16 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />
      <div className="h-14 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />
      <div className="h-16 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />

      {/* Las dos tablas, con la altura que van a ocupar. */}
      {[8, 12].map((filas, indice) => (
        <div
          key={indice}
          className="space-y-px rounded-card border bg-card p-2 shadow-[var(--shadow)]"
        >
          {Array.from({ length: filas }, (_, i) => (
            <div key={i} className="h-9 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ))}
    </div>
  );
}
