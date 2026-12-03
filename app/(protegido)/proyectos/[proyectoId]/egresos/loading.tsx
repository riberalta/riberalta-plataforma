export default function CargandoEgresos() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="h-7 w-32 animate-pulse rounded bg-muted" />
        <div className="h-4 w-80 animate-pulse rounded bg-muted" />
      </div>

      <div className="h-24 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />
      <div className="h-20 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />

      {/* Once partidas más el pie: la altura que la tabla real va a ocupar, para
          que el contenido no salte cuando llegue. */}
      <div className="space-y-px rounded-card border bg-card p-2 shadow-[var(--shadow)]">
        {Array.from({ length: 12 }, (_, indice) => (
          <div key={indice} className="h-9 animate-pulse rounded bg-muted" />
        ))}
      </div>
    </div>
  );
}
