export default function CargandoCatalogos() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="h-7 w-28 animate-pulse rounded bg-muted" />
        <div className="h-4 w-96 animate-pulse rounded bg-muted" />
      </div>

      <div className="flex gap-3 border-b pb-2">
        {Array.from({ length: 4 }, (_, indice) => (
          <div key={indice} className="h-6 w-28 animate-pulse rounded bg-muted" />
        ))}
      </div>

      <div className="space-y-px rounded-card border bg-card p-2 shadow-[var(--shadow)]">
        {Array.from({ length: 6 }, (_, indice) => (
          <div key={indice} className="h-9 animate-pulse rounded bg-muted" />
        ))}
      </div>
    </div>
  );
}
