import type { BetKey } from "@/lib/domain";
import type { ScoreOutcome } from "@/lib/scoring";
import type { WeekendDriver } from "@/lib/weekend-types";

import { DriverAvatar } from "@/components/ui/driver-avatar";

import type { BetMeta } from "./bet-meta";

const OUTCOME_LABELS: Record<ScoreOutcome, string> = {
  EXACT_POSITION: "exact",
  OTHER_PODIUM_POSITION: "podium",
  TOP10_CONSOLATION: "top 10",
  OTHER_TOP10_POSITION: "top 10",
  WIN: "validé",
  MISS: "manqué",
  LOSS: "manqué",
  VOID: "annulé",
  NOT_PREDICTED: "non saisi",
  PENDING_RESULT: "en attente",
  MISSING_ODDS: "cote manquante",
};

export function BetCard({
  bet,
  meta,
  driver,
  odd,
  points,
  outcome,
  scored,
  disabled,
  onClick,
}: {
  bet: BetKey;
  meta: BetMeta;
  driver: WeekendDriver | undefined;
  odd: string | null;
  points: number;
  outcome?: ScoreOutcome;
  scored: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const lost =
    outcome === "MISS" || outcome === "LOSS" || outcome === "NOT_PREDICTED";
  const pending =
    outcome === "PENDING_RESULT" || outcome === "MISSING_ODDS";
  const outcomeLabel = outcome ? OUTCOME_LABELS[outcome] : null;

  const ariaParts = [
    meta.label,
    driver ? driver.fullName : disabled ? "aucun pronostic" : "aucun pilote",
    odd ? `cote ${odd}` : null,
    scored && outcomeLabel ? outcomeLabel : `${points} points`,
  ].filter(Boolean);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaParts.join(", ")}
      className={`flex min-h-[64px] w-full items-center justify-between gap-3 rounded-xl border border-borderSubtle bg-bgMain p-3 text-left transition ${
        disabled
          ? "cursor-not-allowed opacity-80"
          : "hover:border-borderSubtle hover:bg-surfaceAlt"
      }`}
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-borderSubtle bg-surface font-mono text-[11px] font-extrabold text-textMain">
          {meta.short}
        </span>
        {driver && (
          <DriverAvatar
            code={driver.code}
            headshotUrl={driver.headshotUrl}
            teamColorHex={driver.teamColorHex}
            size={30}
          />
        )}
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span
              className={`truncate text-sm font-extrabold ${
                driver ? "text-textMain" : "text-textMuted"
              }`}
            >
              {driver
                ? driver.fullName
                : disabled
                  ? "Aucun pronostic"
                  : "Choisir un pilote"}
            </span>
            {driver?.number !== null && driver?.number !== undefined && (
              <span className="font-mono text-[11px] text-textMuted">
                #{driver.number}
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-[11px] text-textMuted">
            {driver ? `${driver.teamName} • ${meta.subtitle}` : meta.subtitle}
          </span>
        </span>
      </span>

      <span className="shrink-0 text-right">
        <span className="block font-mono text-xs font-extrabold text-telemetry">
          {odd ?? "—"}
        </span>
        <span
          className={`mt-0.5 block font-mono text-[11px] ${
            lost
              ? "text-textMuted line-through"
              : pending
                ? "text-amber-300"
                : points > 0
                  ? "text-telemetry"
                  : "text-textMuted"
          }`}
        >
          {!driver
            ? scored && outcomeLabel
              ? outcomeLabel
              : "—"
            : scored
              ? outcome === "NOT_PREDICTED"
                ? outcomeLabel
                : pending
                  ? outcomeLabel
                  : `${outcomeLabel} · ${points > 0 ? "+" : ""}${points} pts`
              : `${points > 0 ? "+" : ""}${points} pts`}
        </span>
      </span>
    </button>
  );
}
