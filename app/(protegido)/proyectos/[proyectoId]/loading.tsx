function EsqueletoBloque() {
  return (
    <div className="animate-pulse space-y-2 rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div className="h-3 w-24 rounded bg-muted" />
      {[1, 2, 3, 4, 5].map((n) => (
        <div key={n} className="h-6 rounded bg-muted" />
      ))}
    </div>
  );
}

export default function CargandoProyecto() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-7 w-56 animate-pulse rounded bg-muted" />
        <div className="h-4 w-40 animate-pulse rounded bg-muted" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
          <div
            key={n}
            className="h-20 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]"
          />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <EsqueletoBloque />
        <EsqueletoBloque />
      </div>
    </div>
  );
}
