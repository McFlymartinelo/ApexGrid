import Link from "next/link";

import { LocalTime } from "@/components/grid/local-time";
import { STATUS_DOT_CLASSES } from "@/components/grid/status-badge";
import {
  EXTRA_SESSION_LABELS,
  EXTRA_SESSION_SHORT_LABELS,
  SESSION_SHORT_LABELS,
  type ExtraSessionType,
  type SessionType,
} from "@/lib/domain";
import { SESSION_STATUS_LABELS } from "@/lib/session-messages";
import type {
  WeekendExtraSessionView,
  WeekendSessionView,
} from "@/lib/weekend-types";

type RailItem =
  | { kind: "session"; startsAtUtc: string; session: WeekendSessionView }
  | {
      kind: "extra";
      startsAtUtc: string;
      extra: WeekendExtraSessionView;
    };

/**
 * Session switcher for the weekend page: every session of the weekend on one
 * timeline. Free practices and the sprint shootout are read-only information,
 * so they are rendered as muted cards that cannot be opened for predictions.
 */
export function WeekendSessionRail({
  sessions,
  extraSessions = [],
  selectedType,
  selectedPractice = null,
  grandPrixId,
}: {
  sessions: WeekendSessionView[];
  extraSessions?: WeekendExtraSessionView[];
  selectedType: SessionType;
  selectedPractice?: ExtraSessionType | null;
  grandPrixId: string;
}) {
  const items: RailItem[] = [
    ...sessions.map(
      (session): RailItem => ({
        kind: "session",
        startsAtUtc: session.startsAtUtc,
        session,
      }),
    ),
    ...extraSessions.map(
      (extra): RailItem => ({
        kind: "extra",
        startsAtUtc: extra.startsAtUtc,
        extra,
      }),
    ),
  ].sort((a, b) => a.startsAtUtc.localeCompare(b.startsAtUtc));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-textMuted">
          Programme du week-end
        </span>
        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-textMuted/70">
          heure locale
        </span>
      </div>

      <div className="-mx-0.5 flex snap-x gap-2 overflow-x-auto px-0.5 pb-1">
        {items.map((item) => {
          if (item.kind === "extra") {
            return (
              <ExtraSessionCard
                key={item.extra.type}
                extra={item.extra}
                href={`/gp?gp=${grandPrixId}&session=${selectedType}&practice=${item.extra.type}`}
                active={selectedPractice === item.extra.type}
              />
            );
          }

          const { session } = item;
          const active = session.type === selectedType;
          return (
            <Link
              key={session.id}
              href={`/gp?gp=${grandPrixId}&session=${session.type}`}
              aria-current={active ? "page" : undefined}
              className={`relative min-w-[96px] flex-1 snap-start overflow-hidden rounded-2xl border p-2.5 text-left transition ${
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
                  className={`truncate text-xs font-extrabold ${
                    active ? "text-racingRedLight" : "text-textMain"
                  }`}
                >
                  {SESSION_SHORT_LABELS[session.type]}
                </span>
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_CLASSES[session.status]}`}
                />
              </span>
              <span className="mt-1 block truncate text-[11px] text-textMuted">
                {SESSION_STATUS_LABELS[session.status]}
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
    </div>
  );
}

function ExtraSessionCard({
  extra,
  href,
  active,
}: {
  extra: WeekendExtraSessionView;
  href: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={EXTRA_SESSION_LABELS[extra.type]}
      className={`min-w-[96px] flex-1 snap-start rounded-2xl border p-2.5 text-left transition ${
        active
          ? "border-racingRed/60 bg-surfaceAlt shadow-lg shadow-racingRed/10"
          : "border-dashed border-borderSubtle/80 bg-bgMain/40 hover:border-borderSubtle hover:bg-surfaceAlt/50"
      }`}
    >
      <span className="flex items-center justify-between gap-1">
        <span
          className={`font-mono text-[10px] font-bold uppercase tracking-[0.1em] ${
            active ? "text-racingRedLight" : "text-textMuted"
          }`}
        >
          {EXTRA_SESSION_SHORT_LABELS[extra.type]}
        </span>
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-textMuted/30"
        />
      </span>
      <span className="mt-1 block text-[11px] font-bold leading-tight text-textMuted">
        {EXTRA_SESSION_LABELS[extra.type]}
      </span>
      <LocalTime
        iso={extra.startsAtUtc}
        className="mt-1.5 block font-mono text-sm font-black text-textMain/80"
      />
      <LocalTime
        iso={extra.startsAtUtc}
        mode="date"
        className="mt-0.5 block font-mono text-[10px] text-textMuted/70"
      />
    </Link>
  );
}
