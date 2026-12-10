import type {
  PaddockDnfBucket,
  SessionStatus,
  SessionType,
} from "./domain";
import { checkPredictionWrite, type SessionTiming } from "./session-status";

/**
 * V2 Lot A §2.1 — a Paddock answer can stay empty, but the row is still a
 * server-validated write: same clock/status rules as a grid, and the duel pick
 * must belong to the session's duel.
 */

export type PaddockDraft = {
  duelDriverExternalId: string | null;
  safetyCarDeployed: boolean | null;
  dnfBucket: PaddockDnfBucket | null;
};

export const EMPTY_PADDOCK_DRAFT: PaddockDraft = {
  duelDriverExternalId: null,
  safetyCarDeployed: null,
  dnfBucket: null,
};

export type PaddockWriteReason =
  | "STATUS_NOT_OPEN"
  | "LOCK_TIME_REACHED"
  | "ODDS_NOT_PUBLISHED"
  | "NOT_RACE"
  | "NO_DUEL"
  | "INVALID_DUEL_DRIVER";

export type PaddockWriteDecision =
  | { ok: true; picks: PaddockDraft }
  | {
      ok: false;
      reason: PaddockWriteReason;
      effectiveStatus: SessionStatus;
    };

export function validatePaddockWrite(input: {
  sessionType: SessionType;
  timing: SessionTiming;
  oddsPublished: boolean;
  /** The two drivers of the duel, or null when the session has no duel yet. */
  duelDriverExternalIds: readonly string[] | null;
  picks: PaddockDraft;
  now: Date;
}): PaddockWriteDecision {
  const permission = checkPredictionWrite(input.timing, input.now);
  if (!permission.writable) {
    return {
      ok: false,
      reason: permission.reason,
      effectiveStatus: permission.effectiveStatus,
    };
  }

  if (input.sessionType !== "RACE") {
    return {
      ok: false,
      reason: "NOT_RACE",
      effectiveStatus: permission.effectiveStatus,
    };
  }

  if (!input.oddsPublished) {
    return {
      ok: false,
      reason: "ODDS_NOT_PUBLISHED",
      effectiveStatus: permission.effectiveStatus,
    };
  }

  if (input.picks.duelDriverExternalId !== null) {
    if (!input.duelDriverExternalIds) {
      return {
        ok: false,
        reason: "NO_DUEL",
        effectiveStatus: permission.effectiveStatus,
      };
    }
    if (
      !input.duelDriverExternalIds.includes(
        input.picks.duelDriverExternalId,
      )
    ) {
      return {
        ok: false,
        reason: "INVALID_DUEL_DRIVER",
        effectiveStatus: permission.effectiveStatus,
      };
    }
  }

  return { ok: true, picks: { ...input.picks } };
}

export function hasAnyPaddockPick(picks: PaddockDraft): boolean {
  return (
    picks.duelDriverExternalId !== null ||
    picks.safetyCarDeployed !== null ||
    picks.dnfBucket !== null
  );
}

export type SavePaddockResult =
  | { ok: true; savedAtUtc: string }
  | {
      ok: false;
      error:
        | "UNAUTHENTICATED"
        | "INVALID_INPUT"
        | "SESSION_NOT_FOUND"
        | "RATE_LIMITED"
        | "INTERNAL"
        | PaddockWriteReason;
      retryAfterSeconds?: number;
    };
