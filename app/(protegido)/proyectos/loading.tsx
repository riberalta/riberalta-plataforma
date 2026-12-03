function EsqueletoTarjeta() {
  return (
    <div className="animate-pulse rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div className="h-5 w-2/3 rounded bg-muted" />
      <div className="mt-2 h-3 w-1/3 rounded bg-muted" />
      <div className="mt-4 grid grid-cols-2 gap-3">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-8 rounded bg-muted" />
        ))}
      </div>
      <div className="mt-4 h-3 w-1/2 rounded bg-muted" />
      <div className="mt-3 h-9 w-24 rounded bg-muted" />
    </div>
  );
}

export default function CargandoPortafolio() {
  return (
    <div className="space-y-6">
      <div className="h-7 w-40 animate-pulse rounded bg-muted" />
      <div className="grid gap-4 sm:grid-cols-2">
        {[1, 2, 3, 4].map((n) => (
          <EsqueletoTarjeta key={n} />
        ))}
      </div>
    </div>
  );
}
