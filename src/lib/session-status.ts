import type { SessionStatus, SessionType } from "./domain";

/** V1.5 §1.2 — the late-swap window closes this many minutes before the race. */
export const SWAP_CLOSE_BEFORE_START_MIN = 5;

/** V2 Lot C — keep the live status a little after the scheduled end. */
export const LIVE_END_MARGIN_MIN = 10;

export type SessionTiming = {
  status: SessionStatus;
  lockAtUtc: Date;
  /** Required to derive LIVE; optional so existing callers keep working. */
  startsAtUtc?: Date;
  endsAtUtc?: Date;
  /** True when the live feature is enabled and the session is mapped. */
  liveEnabled?: boolean;
};

const STATUS_ORDER: Record<SessionStatus, number> = {
  OPEN: 0,
  LOCKED: 1,
  LIVE: 2,
  PROVISIONAL: 3,
  FINAL: 4,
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

  // Official states are terminal for the clock-based derivation.
  if (session.status === "PROVISIONAL" || session.status === "FINAL") {
    return session.status;
  }

  if (session.liveEnabled && session.startsAtUtc && session.endsAtUtc) {
    const startsAt = timestamp(session.startsAtUtc, "starts_at_utc");
    const endsAt =
      timestamp(session.endsAtUtc, "ends_at_utc") +
      LIVE_END_MARGIN_MIN * 60_000;

    if (current >= startsAt && current <= endsAt) {
      return "LIVE";
    }
  }

  // A stored LIVE outside the window means the worker has not caught up yet:
  // never keep claiming a live feed that is gone.
  if (session.status === "LIVE") {
    return "PROVISIONAL";
  }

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

/**
 * V1.5 §1.3 — instant when grids, jokers and late swaps become visible to the
 * other league members:
 * - QUALIFYING and SPRINT: at lock time;
 * - RACE: 5 minutes before the start, never before the lock. Races now lock at
 *   the start, so they are revealed at the start.
 */
export function computeRevealAtUtc(input: {
  type: SessionType;
  startsAtUtc: Date;
  lockAtUtc: Date;
}): Date {
  const startsAt = timestamp(input.startsAtUtc, "starts_at_utc");
  const lockAt = timestamp(input.lockAtUtc, "lock_at_utc");
  const revealAt =
    input.type === "RACE"
      ? startsAt - SWAP_CLOSE_BEFORE_START_MIN * 60_000
      : lockAt;

  // Defensive: the database constraints enforce the same bounds.
  return new Date(Math.min(Math.max(revealAt, lockAt), startsAt));
}

/**
 * V1.5 §1.3 — other members' picks are only revealed once `now` reaches
 * `reveal_at_utc`, which can be later than the lock for the race.
 */
export function arePredictionsRevealed(
  session: { revealAtUtc: Date },
  now: Date,
): boolean {
  return (
    timestamp(now, "now") >= timestamp(session.revealAtUtc, "reveal_at_utc")
  );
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
