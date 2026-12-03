export default function CargandoProforma() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-7 w-28 animate-pulse rounded bg-muted" />
        <div className="h-4 w-96 animate-pulse rounded bg-muted" />
      </div>

      <div className="space-y-2">
        <div className="h-5 w-40 animate-pulse rounded bg-muted" />
        <div className="h-40 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />
      </div>

      <div className="space-y-2">
        <div className="h-5 w-24 animate-pulse rounded bg-muted" />
        <div className="h-52 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {Array.from({ length: 5 }, (_, indice) => (
          <div
            key={indice}
            className="h-24 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]"
          />
        ))}
      </div>
    </div>
  );
}
