function EsqueletoBloque({ renglones }: { renglones: number }) {
  return (
    <div className="space-y-2 rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div className="h-3 w-32 animate-pulse rounded bg-muted" />
      {Array.from({ length: renglones }, (_, indice) => (
        <div key={indice} className="h-6 animate-pulse rounded bg-muted" />
      ))}
    </div>
  );
}

export default function CargandoUnidad() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="h-4 w-24 animate-pulse rounded bg-muted" />
        <div className="h-7 w-48 animate-pulse rounded bg-muted" />
      </div>

      {/* Cuatro bloques, en el mismo orden y con el peso aproximado del real. */}
      <EsqueletoBloque renglones={3} />
      <EsqueletoBloque renglones={7} />
      <EsqueletoBloque renglones={6} />
      <EsqueletoBloque renglones={8} />
    </div>
  );
}
