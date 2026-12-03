export default function CargandoObra() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="h-7 w-24 animate-pulse rounded bg-muted" />
        <div className="h-4 w-96 animate-pulse rounded bg-muted" />
      </div>

      {/* La banda de cuatro cifras. */}
      <div className="h-24 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />

      {/*
        La geometría final y no un spinner: doce renglones más el encabezado y el
        pie es la altura que ocupa el catálogo cuando llega, así que el contenido
        no salta. Ahuehuetes tiene 107 contratistas, pero la tabla hace scroll —
        lo que importa es que el bloque no cambie de alto.
      */}
      <div className="h-5 w-28 animate-pulse rounded bg-muted" />
      <div className="space-y-px rounded-card border bg-card p-2 shadow-[var(--shadow)]">
        {Array.from({ length: 14 }, (_, indice) => (
          <div key={indice} className="h-9 animate-pulse rounded bg-muted" />
        ))}
      </div>

      <div className="h-5 w-24 animate-pulse rounded bg-muted" />
      <div className="h-28 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />
    </div>
  );
}
