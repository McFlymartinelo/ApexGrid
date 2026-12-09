"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] render error:", error.message);
  }, [error]);

  return (
    <section className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5">
      <span className="grid h-11 w-11 place-items-center rounded-xl border border-rose-500/40 bg-rose-500/15 text-rose-300">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </span>
      <h2 className="mt-3 text-sm font-extrabold text-rose-100">
        Impossible d&apos;afficher cette vue
      </h2>
      <p className="mt-1 text-[11px] leading-relaxed text-rose-200/80">
        Une erreur est survenue pendant le chargement. Tes données n&apos;ont
        pas été modifiées.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-3 flex min-h-touch items-center gap-2 rounded-xl border border-rose-500/40 bg-bgMain/60 px-3.5 text-[11px] font-bold text-rose-200 transition hover:bg-bgMain"
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        Réessayer
      </button>
    </section>
  );
}
