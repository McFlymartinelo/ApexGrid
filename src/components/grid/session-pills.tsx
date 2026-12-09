import Link from "next/link";

import { SESSION_LABELS, type SessionType } from "@/lib/domain";
import type { WeekendSessionView } from "@/lib/weekend-types";

import { LocalTime } from "./local-time";
import { STATUS_DOT_CLASSES } from "./status-badge";

export function SessionPills({
  sessions,
  selectedType,
  basePath,
  extraParams,
}: {
  sessions: WeekendSessionView[];
  selectedType: SessionType;
  basePath: string;
  extraParams?: Record<string, string>;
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
        const query = new URLSearchParams({
          session: session.type,
          ...extraParams,
        });
        return (
          <Link
            key={session.id}
            href={`${basePath}?${query.toString()}`}
            aria-current={active ? "page" : undefined}
            className={`min-h-[64px] rounded-2xl border p-2.5 text-left transition ${
              active
                ? "border-racingRed bg-surfaceAlt text-textMain shadow"
                : "border-borderSubtle bg-surface text-textMuted hover:text-textMain"
            }`}
          >
            <span className="mb-1 flex items-center justify-between gap-1">
              <span
                className={`font-mono text-[11px] font-bold ${
                  active ? "text-racingRedLight" : "text-textMuted"
                }`}
              >
                {session.type}
              </span>
              <span
                aria-hidden="true"
                title={`Statut ${session.status}`}
                className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT_CLASSES[session.status]}`}
              />
            </span>
            <span className="block truncate text-xs font-extrabold text-textMain">
              {SESSION_LABELS[session.type]}
            </span>
            <LocalTime
              iso={session.startsAtUtc}
              className="mt-0.5 block font-mono text-[11px] text-textMuted"
            />
          </Link>
        );
      })}
    </div>
  );
}
