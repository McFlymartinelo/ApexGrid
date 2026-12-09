import type { BetKey, SessionType } from "@/lib/domain";
import type { ScoreOutcome, PotentialScore } from "@/lib/scoring";
import type { SessionScoreView, WeekendDriver } from "@/lib/weekend-types";

import { betMetaFor } from "./bet-meta";

const OUTCOME_TITLES: Record<ScoreOutcome, string> = {
  EXACT_POSITION: "exact",
  OTHER_PODIUM_POSITION: "podium",
  WIN: "validé",
  MISS: "manqué",
  LOSS: "manqué",
  NOT_PREDICTED: "non saisi",
  PENDING_RESULT: "en attente",
  MISSING_ODDS: "cote manquante",
};

export function BreakdownPanel({
  sessionType,
  potential,
  score,
  drivers,
}: {
  sessionType: SessionType;
  potential: PotentialScore;
  score: SessionScoreView | null;
  drivers: WeekendDriver[];
}) {
  const driversByExternal = new Map(
    drivers.map((driver) => [driver.externalId, driver]),
  );
  const total = score ? score.total : potential.total;
  const lines = score ? score.lines : potential.lines;
  const pending = score !== null && !score.complete;

  return (
    <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
      <div className="flex items-center justify-between gap-2 border-b border-borderSubtle pb-2">
        <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-textMain">
          {score
            ? `Score calculé (${score.status})`
            : "Simulateur de gain max (entiers)"}
        </h2>
        <span className="font-mono text-base font-black text-telemetry">
          {total > 0 ? "+" : ""}
          {total} pts
        </span>
      </div>

      {lines.length === 0 ? (
        <p className="pt-3 text-[11px] text-textMuted">
          Aucun pronostic saisi pour cette séance.
        </p>
      ) : (
        <ul className="space-y-1.5 pt-3">
          {lines.map((line) => {
            const meta = betMetaFor(line.bet as BetKey, sessionType);
            const driver = line.driverExternalId
              ? driversByExternal.get(line.driverExternalId)
              : null;
            const outcome = "outcome" in line ? line.outcome : null;
            const lost =
              outcome === "MISS" ||
              outcome === "LOSS" ||
              outcome === "NOT_PREDICTED";
            const isPending =
              outcome === "PENDING_RESULT" || outcome === "MISSING_ODDS";

            const title = outcome
              ? OUTCOME_TITLES[outcome]
              : `${line.percentage} %`;

            return (
              <li
                key={line.bet}
                className="flex items-center justify-between gap-2 rounded-lg bg-bgMain px-3 py-1.5 text-[11px]"
              >
                <span
                  className={`min-w-0 flex-1 truncate ${
                    lost
                      ? "text-textMuted line-through"
                      : isPending
                        ? "text-amber-300"
                        : "text-textMain"
                  }`}
                >
                  <span className="font-mono font-bold">{meta.short}</span>{" "}
                  {title}
                  {driver ? ` — ${driver.code}` : ""}
                </span>
                <span className="shrink-0 font-mono text-textMuted">
                  {line.odd ?? "—"}
                  {line.percentage === null || outcome === "NOT_PREDICTED"
                    ? ""
                    : ` × ${line.percentage} %`}
                </span>
                <span
                  className={`w-16 shrink-0 text-right font-mono font-bold ${
                    lost
                      ? "text-textMuted"
                      : isPending
                        ? "text-amber-300"
                        : line.points > 0
                          ? "text-telemetry"
                          : "text-textMuted"
                  }`}
                >
                  {isPending ? "—" : `+${line.points} pts`}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {pending && (
        <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-200/80">
          Score incomplet : une donnée officielle manque encore. Il ne sera pas
          figé avant d&apos;être complet.
        </p>
      )}
    </section>
  );
}
