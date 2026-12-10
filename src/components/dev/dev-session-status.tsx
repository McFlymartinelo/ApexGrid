"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FlaskConical, Loader2, RotateCcw } from "lucide-react";

import { RESULT_REVEAL_REPLAY_EVENT } from "@/components/grid/session-result-reveal";
import type { SessionStatus } from "@/lib/domain";

const STATUSES: readonly SessionStatus[] = [
  "OPEN",
  "LOCKED",
  "LIVE",
  "PROVISIONAL",
  "FINAL",
];

export function DevSessionStatus({
  sessionId,
  status,
  canReplayReveal = false,
}: {
  sessionId: string;
  status: SessionStatus;
  /** True when the page has a scored result to replay. */
  canReplayReveal?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<SessionStatus | null>(null);

  async function setStatus(nextStatus: SessionStatus) {
    if (busy) return;
    setBusy(nextStatus);
    await fetch("/api/dev/session-status", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId, status: nextStatus }),
    });
    setBusy(null);
    router.refresh();
  }

  function replayReveal() {
    window.dispatchEvent(
      new CustomEvent(RESULT_REVEAL_REPLAY_EVENT, {
        detail: { sessionId },
      }),
    );
  }

  return (
    <div className="rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          Dev · statut de la séance
        </span>
        <span className="font-mono text-[11px] text-textMuted">
          stocké : {status}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {STATUSES.map((item) => (
          <button
            key={item}
            type="button"
            disabled={busy !== null}
            onClick={() => setStatus(item)}
            className={`flex min-h-touch items-center gap-1 rounded-lg border px-2.5 font-mono text-[11px] font-bold transition ${
              item === status
                ? "border-amber-500/50 bg-amber-500/20 text-amber-200"
                : "border-borderSubtle bg-bgMain text-textMuted hover:text-textMain"
            } disabled:opacity-60`}
          >
            {busy === item && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            {item}
          </button>
        ))}
        {canReplayReveal && (
          <button
            type="button"
            onClick={replayReveal}
            className="flex min-h-touch items-center gap-1 rounded-lg border border-telemetry/40 bg-telemetry/10 px-2.5 font-mono text-[11px] font-bold text-telemetry transition hover:bg-telemetry/15"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Rejouer l&apos;animation
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-textMuted">
        OPEN repousse le verrouillage à +1 h (et décale le week-end si la
        séance est déjà passée). PROVISIONAL/FINAL testent la lecture seule ;
        les résultats et scores viennent du panneau Admin.
      </p>
    </div>
  );
}
