export default function CargandoAvisoDePrivacidad() {
  return (
    <main className="mx-auto min-h-screen max-w-2xl px-6 py-12">
      <div className="space-y-3">
        <div className="h-3 w-20 animate-pulse rounded bg-muted" />
        <div className="h-7 w-64 animate-pulse rounded bg-muted" />
        <div className="h-3 w-40 animate-pulse rounded bg-muted" />
      </div>
      <div className="mt-8 space-y-3">
        {Array.from({ length: 6 }, (_, indice) => (
          <div key={indice} className="h-4 w-full animate-pulse rounded bg-muted" />
        ))}
      </div>
    </main>
  );
}
