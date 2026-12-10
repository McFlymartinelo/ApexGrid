"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCcw, Wrench } from "lucide-react";

import { resyncDriversAndResultsAction } from "@/app/(app)/admin/actions";

export function AdminSyncPanel() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    setError(null);

    const result = await resyncDriversAndResultsAction();
    setBusy(false);

    if (result.ok) {
      setMessage(result.message);
      router.refresh();
      return;
    }
    setError(result.message ?? result.error);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
      <div className="flex items-start gap-2.5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-telemetry/30 bg-telemetry/10 text-telemetry">
          <Wrench className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-extrabold text-textMain">
            Re-synchroniser les pilotes &amp; re-parser les résultats
          </h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-textMuted">
            Répare les identifiants Jolpica (ex.{" "}
            <code className="font-mono">verstappen</code> →{" "}
            <code className="font-mono">max_verstappen</code>), réimporte les
            résultats déjà stockés, resynchronise les classements et recalcule
            les scores. Les séances FINAL sont rouvertes explicitement.
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl border border-telemetry/40 bg-telemetry/10 text-xs font-extrabold text-telemetry transition hover:bg-telemetry/15 disabled:opacity-50"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCcw className="h-4 w-4" aria-hidden="true" />
        )}
        {busy ? "Resynchronisation…" : "Lancer la resynchronisation complète"}
      </button>

      {message && (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] leading-relaxed text-emerald-200">
          {message}
        </p>
      )}
      {error && (
        <p className="rounded-xl border border-racingRed/30 bg-racingRed/10 px-3 py-2 text-[11px] leading-relaxed text-racingRedLight">
          {error}
        </p>
      )}
    </section>
  );
}
