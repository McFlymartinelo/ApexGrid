import Link from "next/link";

import { SESSION_SHORT_LABELS, type SessionType } from "@/lib/domain";
import { SESSION_STATUS_LABELS } from "@/lib/session-messages";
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
      // A sprint weekend has four sessions: two rows on a phone.
      className={`grid gap-2 ${
        sessions.length > 3 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"
      }`}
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
                className={`truncate text-[13px] font-extrabold ${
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
            <span className="block truncate text-xs text-textMuted">
              {SESSION_STATUS_LABELS[session.status]}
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
