export default function CargandoInventario() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="h-7 w-40 animate-pulse rounded bg-muted" />
        <div className="h-4 w-72 animate-pulse rounded bg-muted" />
      </div>

      <div className="h-20 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />

      <div className="h-9 w-full animate-pulse rounded-[6px] bg-muted" />

      {/*
        Veinte renglones y no cinco: es la altura que la tabla real va a
        ocupar, así que el contenido no salta cuando llega. Un esqueleto más
        corto que su contenido empuja la página hacia abajo al resolverse, que
        es peor que no tener esqueleto.
      */}
      <div className="space-y-px rounded-card border bg-card p-2 shadow-[var(--shadow)]">
        {Array.from({ length: 20 }, (_, indice) => (
          <div key={indice} className="h-9 animate-pulse rounded bg-muted" />
        ))}
      </div>
    </div>
  );
}
