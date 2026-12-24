import type { ScoreOutcome } from "@/lib/scoring";

/** Compact pole / fastest lap / retirement bet. */
export function BonusTile({
  label,
  driverName,
  points,
  outcome,
  active,
  disabled,
  onClick,
}: {
  label: string;
  driverName: string | null;
  points: number;
  /** Set once the session is scored. */
  outcome?: ScoreOutcome;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const value = !driverName
    ? ""
    : outcome === "PENDING_RESULT"
      ? "en attente"
      : outcome === "MISSING_ODDS"
        ? "sans cote"
        : outcome === "VOID"
          ? "annulé"
          : points > 0
            ? `+${points}`
            : "0";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-[62px] min-w-0 flex-col justify-center gap-0.5 rounded-xl border px-3 py-2 text-left transition ${
        active
          ? "border-racingRed bg-racingRed/15"
          : `border-borderSubtle bg-bgMain ${disabled ? "" : "hover:bg-surfaceAlt"}`
      }`}
    >
      <span className="text-xs text-textMuted">{label}</span>
      <span className="flex items-baseline justify-between gap-1.5">
        <span
          className={`min-w-0 truncate text-sm font-bold ${
            driverName || !disabled ? "text-textMain" : "text-textMuted"
          }`}
        >
          {driverName ?? (disabled ? "Non saisi" : "Choisir")}
        </span>
        <span
          className={`shrink-0 font-mono text-[13px] font-bold ${
            points > 0 ? "text-telemetry" : "text-textMuted"
          }`}
        >
          {value}
        </span>
      </span>
    </button>
  );
}
