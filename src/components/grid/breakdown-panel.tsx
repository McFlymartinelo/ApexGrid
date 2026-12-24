import { isPaddockBetKey, type SessionType } from "@/lib/domain";
import type { ScoreOutcome, PotentialScore } from "@/lib/scoring";
import type { SessionScoreView, WeekendDriver } from "@/lib/weekend-types";

import { betMetaFor, paddockBetMetaFor } from "./bet-meta";

function multiplierLabel(percentage: number): string {
  return `×${(percentage / 100).toFixed(2).replace(".", ",")}`;
}

const OUTCOME_TITLES: Record<ScoreOutcome, string> = {
  EXACT_POSITION: "exact",
  OTHER_PODIUM_POSITION: "podium",
  TOP10_CONSOLATION: "consolation top 10",
  OTHER_TOP10_POSITION: "top 10",
  WIN: "validé",
  MISS: "manqué",
  LOSS: "manqué",
  VOID: "annulé",
  NOT_PREDICTED: "non saisi",
  PENDING_RESULT: "en attente",
  MISSING_ODDS: "cote manquante",
};

export function BreakdownPanel({
  sessionType,
  potential,
  score,
  drivers,
  embedded = false,
}: {
  sessionType: SessionType;
  potential: PotentialScore;
  score: SessionScoreView | null;
  drivers: WeekendDriver[];
  /** Render only the lines, without card chrome/header (for a <details>). */
  embedded?: boolean;
}) {
  const driversByExternal = new Map(
    drivers.map((driver) => [driver.externalId, driver]),
  );
  const total = score ? score.total : potential.total;
  const lines = score ? score.lines : potential.lines;
  const pending = score !== null && !score.complete;
  const multipliersApplied =
    score !== null &&
    (score.jokers?.drsDouble === true ||
      (score.streak !== null && score.streak.percentage > 100));

  return (
    <section
      className={
        embedded
          ? ""
          : "rounded-2xl border border-borderSubtle bg-surface p-4"
      }
    >
      {!embedded && (
        <div className="flex items-center justify-between gap-2 border-b border-borderSubtle pb-2">
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-textMain">
            {score
              ? `Tes points (${score.status === "FINAL" ? "définitifs" : "provisoires"})`
              : "Gain maximum possible"}
          </h2>
          <span className="font-mono text-base font-black text-telemetry">
            {total > 0 ? "+" : ""}
            {total} pts
          </span>
        </div>
      )}

      {lines.length === 0 ? (
        <p className="pt-3 text-[11px] text-textMuted">
          Aucun pronostic saisi pour cette séance.
        </p>
      ) : (
        <ul className="space-y-1.5 pt-3">
          {lines.map((line) => {
            const meta = isPaddockBetKey(line.bet)
              ? paddockBetMetaFor(line.bet)
              : betMetaFor(line.bet, sessionType);
            const driver = line.driverExternalId
              ? driversByExternal.get(line.driverExternalId)
              : null;
            const outcome = "outcome" in line ? line.outcome : null;
            const shielded =
              "shieldApplied" in line && line.shieldApplied === true;
            const lost =
              !shielded &&
              (outcome === "MISS" ||
                outcome === "LOSS" ||
                outcome === "NOT_PREDICTED");
            const isPending =
              outcome === "PENDING_RESULT" || outcome === "MISSING_ODDS";

            const title = shielded
              ? "bouclier DNF"
              : outcome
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

      {score && multipliersApplied && (
        <div className="mt-2 space-y-1 border-t border-borderSubtle pt-2 font-mono text-[11px]">
          <div className="flex items-center justify-between gap-2 text-textMuted">
            <span>Sous-total</span>
            <span>{score.subtotal} pts</span>
          </div>
          {score.jokers?.drsDouble && (
            <div className="flex items-center justify-between gap-2 text-telemetry">
              <span>DRS double</span>
              <span>×2</span>
            </div>
          )}
          {score.streak && score.streak.percentage > 100 && (
            <div className="flex items-center justify-between gap-2 text-violet-300">
              <span>Série · {score.streak.races} GP</span>
              <span>{multiplierLabel(score.streak.percentage)}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 font-bold text-textMain">
            <span>Total</span>
            <span className="text-telemetry">+{score.total} pts</span>
          </div>
        </div>
      )}

      {pending && (
        <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-200/80">
          Il manque encore une partie du résultat. Tes points seront complétés
          dès qu&apos;elle arrive.
        </p>
      )}
    </section>
  );
}
