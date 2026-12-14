export default function CargandoFachada() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="h-7 w-40 animate-pulse rounded bg-muted" />
        <div className="h-4 w-72 animate-pulse rounded bg-muted" />
      </div>
      <div className="h-20 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />
      <div className="h-9 w-64 animate-pulse rounded-[6px] bg-muted" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="h-[28rem] animate-pulse rounded-card border bg-card" />
        <div className="hidden h-64 animate-pulse rounded-card border bg-card lg:block" />
      </div>
    </div>
  );
}
