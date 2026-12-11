import type { ReactNode } from "react";

const HERO_TONES = {
  telemetry: {
    card: "border-telemetry/25 from-telemetry/15",
    bar: "bg-telemetry",
    tile: "border-telemetry/30 bg-telemetry/15 text-telemetry",
    label: "text-telemetry",
    chip: "bg-telemetry/15 text-telemetry",
  },
  violet: {
    card: "border-violet-500/25 from-violet-500/15",
    bar: "bg-violet-400",
    tile: "border-violet-500/30 bg-violet-500/15 text-violet-300",
    label: "text-violet-300",
    chip: "bg-violet-500/15 text-violet-300",
  },
  neutral: {
    card: "border-borderSubtle from-surface",
    bar: "bg-textMuted/40",
    tile: "border-borderSubtle bg-surface text-textMuted",
    label: "text-textMuted",
    chip: "bg-surface text-textMuted",
  },
} as const;

/**
 * Compact accented fact: icon tile, tinted gradient and a colored value.
 * Shared by the weekend hero and the season calendar cards.
 */
export function HeroStat({
  tone,
  icon,
  label,
  value,
  unit,
  badge,
  className = "",
}: {
  tone: keyof typeof HERO_TONES;
  icon: ReactNode;
  label: string;
  value: string;
  unit?: string;
  badge?: string;
  className?: string;
}) {
  const classes = HERO_TONES[tone];

  return (
    <div
      className={`relative overflow-hidden rounded-lg border bg-gradient-to-br via-bgMain to-bgMain px-2 py-1.5 sm:rounded-xl sm:px-3 sm:py-2.5 ${classes.card} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 w-[2px] sm:w-[3px] ${classes.bar}`}
      />
      <div className="flex items-center gap-2.5">
        <span
          className={`hidden h-8 w-8 shrink-0 place-items-center rounded-lg border sm:grid ${classes.tile}`}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <span
            className={`block font-mono text-[8px] font-bold uppercase leading-tight tracking-[0.08em] sm:text-[9px] sm:tracking-[0.12em] ${classes.label}`}
          >
            {label}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-1">
            <span className="font-mono text-xs font-black tabular-nums text-white sm:text-base">
              {value}
              {unit && (
                <span className="ml-0.5 text-[8px] font-bold text-textMuted sm:text-[10px]">
                  {unit}
                </span>
              )}
            </span>
            {badge && (
              <span className="font-mono text-[8px] text-textMuted sm:hidden">
                · {badge.replace(/\btours\b/, "tr.")}
              </span>
            )}
            {badge && (
              <span
                className={`hidden rounded px-1.5 py-0.5 font-mono text-[9px] font-bold sm:inline-flex ${classes.chip}`}
              >
                {badge}
              </span>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
