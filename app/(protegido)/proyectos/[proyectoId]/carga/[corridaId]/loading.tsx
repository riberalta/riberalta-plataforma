export default function CargandoCorrida() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-4 w-32 animate-pulse rounded bg-muted" />
        <div className="h-7 w-64 animate-pulse rounded bg-muted" />
        <div className="h-24 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />
      </div>
      <div className="h-40 animate-pulse rounded-card border bg-card shadow-[var(--shadow)]" />
    </div>
  );
}
