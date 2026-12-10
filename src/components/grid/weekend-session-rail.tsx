import Link from "next/link";

import { LocalTime } from "@/components/grid/local-time";
import { STATUS_DOT_CLASSES } from "@/components/grid/status-badge";
import { SESSION_LABELS, type SessionType } from "@/lib/domain";
import type { WeekendSessionView } from "@/lib/weekend-types";

/**
 * Session switcher for the weekend page: a date/time card per session with a
 * clear active state, rather than a plain tab bar.
 */
export function WeekendSessionRail({
  sessions,
  selectedType,
  grandPrixId,
}: {
  sessions: WeekendSessionView[];
  selectedType: SessionType;
  grandPrixId: string;
}) {
  return (
    <div
      className="grid gap-2"
      style={{
        gridTemplateColumns: `repeat(${Math.max(sessions.length, 1)}, minmax(0, 1fr))`,
      }}
    >
      {sessions.map((session) => {
        const active = session.type === selectedType;
        return (
          <Link
            key={session.id}
            href={`/gp?gp=${grandPrixId}&session=${session.type}`}
            aria-current={active ? "page" : undefined}
            className={`relative overflow-hidden rounded-2xl border p-3 text-left transition ${
              active
                ? "border-racingRed/60 bg-surfaceAlt shadow-lg shadow-racingRed/10"
                : "border-borderSubtle bg-surface hover:border-borderSubtle hover:bg-surfaceAlt/60"
            }`}
          >
            {active && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-racingRed"
              />
            )}
            <span className="flex items-center justify-between gap-1">
              <span
                className={`font-mono text-[10px] font-bold uppercase tracking-[0.1em] ${
                  active ? "text-racingRedLight" : "text-textMuted"
                }`}
              >
                {session.type}
              </span>
              <span
                aria-hidden="true"
                title={`Statut ${session.status}`}
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_CLASSES[session.status]}`}
              />
            </span>
            <span className="mt-1 block truncate text-xs font-extrabold text-textMain">
              {SESSION_LABELS[session.type]}
            </span>
            <LocalTime
              iso={session.startsAtUtc}
              className="mt-1.5 block font-mono text-sm font-black text-textMain"
            />
            <LocalTime
              iso={session.startsAtUtc}
              mode="date"
              className="mt-0.5 block font-mono text-[10px] text-textMuted"
            />
          </Link>
        );
      })}
    </div>
  );
}
