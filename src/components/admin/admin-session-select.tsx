"use client";

import { useRouter } from "next/navigation";

import { SESSION_LABELS } from "@/lib/domain";
import type { AdminSessionOption } from "@/lib/admin-types";

export function AdminSessionSelect({
  sessions,
  selectedId,
}: {
  sessions: AdminSessionOption[];
  selectedId: string;
}) {
  const router = useRouter();

  return (
    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-bold text-textMuted">
      Séance à administrer
      <select
        value={selectedId}
        onChange={(event) =>
          router.push(`/admin?session=${event.target.value}`)
        }
        className="min-h-touch w-full min-w-0 max-w-full rounded-xl border border-borderSubtle bg-surface px-3 text-xs font-normal text-textMain focus:border-telemetry focus:outline-none"
      >
        {sessions.map((session) => (
          <option key={session.id} value={session.id}>
            R{session.round} · {session.grandPrixName} ·{" "}
            {SESSION_LABELS[session.type]} ({session.status}
            {session.oddsPublished ? "" : ", cotes à publier"})
          </option>
        ))}
      </select>
    </label>
  );
}
