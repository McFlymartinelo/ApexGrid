import { Eye, Medal, Moon, type LucideIcon } from "lucide-react";

import {
  BADGE_DESCRIPTIONS,
  BADGE_LABELS,
  BADGE_TYPES,
  type BadgeType,
} from "@/lib/badges";
import { SESSION_STATUS_LABELS } from "@/lib/session-messages";
import type { LeagueAwardView } from "@/lib/league-types";

const ICONS: Record<BadgeType, LucideIcon> = {
  LE_NEZ_CREUX: Eye,
  LE_CHAT_NOIR: Moon,
  L_ETERNEL_SECOND: Medal,
};

function valueNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function valueString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function detail(award: LeagueAwardView): string {
  const value = award.valueJson;

  switch (award.badgeType) {
    case "LE_NEZ_CREUX": {
      const bet = valueString(value.bet)?.toUpperCase() ?? "—";
      const odd = valueString(value.odd) ?? "—";
      const points = valueNumber(value.points) ?? 0;
      return `${bet} · cote ${odd} · +${points} pts`;
    }
    case "LE_CHAT_NOIR": {
      const category = valueString(value.category) ?? "DNF";
      const laps = valueNumber(value.lapsCompleted);
      return `${category} · ${laps === null ? "tours inconnus" : `${laps} tour${laps > 1 ? "s" : ""}`}`;
    }
    case "L_ETERNEL_SECOND": {
      const picks = Array.isArray(value.picks)
        ? value.picks.filter((entry): entry is string => typeof entry === "string")
        : [];
      return `${picks.join(" · ")} · 0 position exacte`;
    }
    default:
      return "—";
  }
}

export function AwardPanel({ awards }: { awards: LeagueAwardView[] }) {
  if (awards.length === 0) return null;

  const byType = new Map<BadgeType, LeagueAwardView[]>();
  for (const award of awards) {
    const list = byType.get(award.badgeType) ?? [];
    list.push(award);
    byType.set(award.badgeType, list);
  }

  const status = awards[0]?.status ?? "PROVISIONAL";

  return (
    <section className="space-y-2.5 rounded-2xl border border-borderSubtle bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold text-textMain">
            Badges du week-end
          </h2>
          <p className="mt-0.5 text-[11px] text-textMuted">
            Attribués après la course, selon les points de chacun.
          </p>
        </div>
        <span
          className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold ${
            status === "FINAL"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-amber-500/30 bg-amber-500/10 text-amber-300"
          }`}
        >
          {SESSION_STATUS_LABELS[status]}
        </span>
      </div>

      <div className="space-y-2">
        {BADGE_TYPES.filter((type) => byType.has(type)).map((type) => {
          const Icon = ICONS[type];
          const winners = byType.get(type) ?? [];

          return (
            <article
              key={type}
              className="rounded-xl border border-borderSubtle bg-bgMain p-3"
            >
              <div className="flex items-start gap-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <h3 className="font-mono text-[11px] font-extrabold uppercase tracking-[0.08em] text-textMain">
                      {BADGE_LABELS[type]}
                    </h3>
                    <span className="text-[11px] text-textMuted">
                      {BADGE_DESCRIPTIONS[type]}
                    </span>
                  </div>

                  <div className="mt-1.5 space-y-1.5">
                    {winners.map((award) => (
                      <div
                        key={award.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-2.5 py-1.5"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-racingRed text-[11px] font-extrabold text-white">
                            {award.avatarSeed.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="truncate text-[11px] font-extrabold text-textMain">
                            {award.displayName}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] text-textMuted">
                          {detail(award)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
