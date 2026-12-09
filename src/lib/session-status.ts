import type { SessionStatus } from "./domain";

export type SessionTiming = {
  status: SessionStatus;
  lockAtUtc: Date;
};

const STATUS_ORDER: Record<SessionStatus, number> = {
  OPEN: 0,
  LOCKED: 1,
  PROVISIONAL: 2,
  FINAL: 3,
};

function timestamp(value: Date, label: string): number {
  const time = value.getTime();
  if (Number.isNaN(time)) {
    throw new Error(`Invalid ${label} date.`);
  }
  return time;
}

/**
 * Derives the real status from the clock (§4). The worker may be late, so the
 * UI and the API must never trust `sessions.status` alone:
 * - OPEN + now >= lock_at_utc → LOCKED;
 * - LOCKED, PROVISIONAL and FINAL already observed by the worker are kept;
 * - status never regresses.
 */
export function getEffectiveStatus(
  session: SessionTiming,
  now: Date,
): SessionStatus {
  const lockAt = timestamp(session.lockAtUtc, "lock_at_utc");
  const current = timestamp(now, "now");

  if (session.status === "OPEN" && current >= lockAt) {
    return "LOCKED";
  }
  return session.status;
}

export function isPredictionWindowOpen(
  session: SessionTiming,
  now: Date,
): boolean {
  return getEffectiveStatus(session, now) === "OPEN";
}

/** Other members' picks are revealed as soon as the session is no longer OPEN. */
export function arePredictionsRevealed(
  session: SessionTiming,
  now: Date,
): boolean {
  return !isPredictionWindowOpen(session, now);
}

export function lockCountdownMs(session: SessionTiming, now: Date): number {
  const remaining =
    timestamp(session.lockAtUtc, "lock_at_utc") - timestamp(now, "now");
  return Math.max(0, remaining);
}

export type PredictionWriteCheck =
  | { writable: true; effectiveStatus: "OPEN" }
  | {
      writable: false;
      reason: "STATUS_NOT_OPEN" | "LOCK_TIME_REACHED";
      effectiveStatus: SessionStatus;
    };

/**
 * Single source of truth for writes (§4): status must be OPEN **and** the
 * clock must be strictly before lock_at_utc. At `now == lock_at_utc` the write
 * is rejected.
 */
export function checkPredictionWrite(
  session: SessionTiming,
  now: Date,
): PredictionWriteCheck {
  const effectiveStatus = getEffectiveStatus(session, now);

  if (session.status !== "OPEN") {
    return { writable: false, reason: "STATUS_NOT_OPEN", effectiveStatus };
  }
  if (effectiveStatus !== "OPEN") {
    return {
      writable: false,
      reason: "LOCK_TIME_REACHED",
      effectiveStatus,
    };
  }
  return { writable: true, effectiveStatus: "OPEN" };
}

export function isStatusAtLeast(
  status: SessionStatus,
  minimum: SessionStatus,
): boolean {
  return STATUS_ORDER[status] >= STATUS_ORDER[minimum];
}
