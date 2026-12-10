import { Sparkles } from "lucide-react";

import type { WeekendStreakView } from "@/lib/weekend-types";

function multiplierLabel(percentage: number): string {
  return `×${(percentage / 100).toFixed(2).replace(".", ",")}`;
}

export function StreakBanner({
  streak,
}: {
  streak: WeekendStreakView | null;
}) {
  if (!streak) return null;

  const activeSegments = Math.min(streak.races, 6);
  const boosted = streak.percentage > 100;

  return (
    <section className="rounded-2xl border border-telemetry/25 bg-gradient-to-br from-telemetry/10 via-telemetry/[0.03] to-violet-500/10 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-telemetry">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Série en cours · {streak.races} GP
          </span>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            {boosted
              ? "Au moins une position exacte lors des courses consécutives."
              : "La série majore la course à partir de 3 GP consécutifs."}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <span className="block font-mono text-lg font-black text-textMain">
            {multiplierLabel(streak.percentage)}
          </span>
          <span className="block font-mono text-[11px] text-textMuted">
            {boosted ? "sur cette course" : "prochain palier"}
          </span>
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-6 gap-1" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <span
            key={index}
            className={`h-1.5 rounded-full ${
              index < activeSegments
                ? index === 2
                  ? "bg-amber-400"
                  : "bg-telemetry"
                : "bg-textMuted/20"
            }`}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-textMuted">
        <span>0–2 · ×1,00</span>
        <span>3 · ×1,10</span>
        <span>4 · ×1,20</span>
        <span>5+ · ×1,30</span>
      </div>
    </section>
  );
}
