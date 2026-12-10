import { z } from "zod";

import type { SessionType } from "../domain";

/** V2 Lot C — pure SSE helpers (auth gate, formatting, event diff). */

export type LiveStreamAccess =
  | { allowed: true }
  | {
      allowed: false;
      reason: "NOT_MEMBER" | "NOT_REVEALED" | "NOT_LIVE_SESSION";
    };

export function liveStreamAccess(input: {
  isMember: boolean;
  sessionType: SessionType;
  revealAtUtc: Date;
  now: Date;
}): LiveStreamAccess {
  if (!input.isMember) return { allowed: false, reason: "NOT_MEMBER" };
  if (input.sessionType !== "RACE" && input.sessionType !== "SPRINT") {
    return { allowed: false, reason: "NOT_LIVE_SESSION" };
  }
  if (input.now.getTime() < input.revealAtUtc.getTime()) {
    return { allowed: false, reason: "NOT_REVEALED" };
  }
  return { allowed: true };
}

export const LIVE_NOTIFY_CHANNEL = "live_session";

export const liveNotifySchema = z.object({
  sessionId: z.string().uuid(),
  version: z.number().int().nonnegative(),
});

export type LiveNotify = z.infer<typeof liveNotifySchema>;

/** The worker→app payload only carries a session id and a version. */
export function parseLiveNotify(payload: string): LiveNotify | null {
  try {
    const parsed = liveNotifySchema.safeParse(JSON.parse(payload));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function parseLastEventId(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function formatSseEvent(input: {
  id?: number;
  event?: string;
  data: unknown;
}): string {
  const lines: string[] = [];
  if (input.id !== undefined) lines.push(`id: ${input.id}`);
  if (input.event) lines.push(`event: ${input.event}`);
  lines.push(`data: ${JSON.stringify(input.data)}`);
  return `${lines.join("\n")}\n\n`;
}


