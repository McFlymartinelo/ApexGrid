export default function AppLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">Chargement…</span>
      <div className="h-4 w-40 animate-pulse rounded bg-surface" />
      <div className="h-8 w-64 animate-pulse rounded-lg bg-surface" />
      <div className="h-44 animate-pulse rounded-2xl border border-borderSubtle bg-surface" />
      <div className="grid grid-cols-3 gap-2">
        <div className="h-20 animate-pulse rounded-2xl bg-surface" />
        <div className="h-20 animate-pulse rounded-2xl bg-surface" />
        <div className="h-20 animate-pulse rounded-2xl bg-surface" />
      </div>
      <div className="h-80 animate-pulse rounded-2xl border border-borderSubtle bg-surface" />
    </div>
  );
}
