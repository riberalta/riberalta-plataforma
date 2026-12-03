export default function CargandoCarga() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-7 w-32 animate-pulse rounded bg-muted" />
        <div className="h-4 w-80 animate-pulse rounded bg-muted" />
      </div>

      {/*
        Ocho tarjetas, la misma cuenta que las de verdad: el grid no debe
        cambiar de alto cuando el esqueleto se resuelve.
      */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 8 }, (_, indice) => (
          <div
            key={indice}
            className="h-32 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]"
          />
        ))}
      </div>

      <div className="space-y-2">
        <div className="h-6 w-48 animate-pulse rounded bg-muted" />
        <div className="h-40 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />
      </div>
    </div>
  );
}
