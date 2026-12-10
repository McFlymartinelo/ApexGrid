import {
  invalidBetsForSession,
  missingRequiredBets,
  BET_KEYS,
  POSITION_BETS,
  type BetKey,
  type SessionStatus,
  type SessionType,
} from "./domain";
import type { DraftPicks } from "./grid-picks";
import {
  checkPredictionWrite,
  type SessionTiming,
} from "./session-status";

export type PredictionWriteReason =
  | "STATUS_NOT_OPEN"
  | "LOCK_TIME_REACHED"
  | "ODDS_NOT_PUBLISHED"
  | "INVALID_BETS"
  | "MISSING_PICKS"
  | "DUPLICATE_PODIUM"
  | "UNKNOWN_DRIVER"
  | "MISSING_ODDS";

export type PredictionWriteDecision =
  | { ok: true; picks: DraftPicks }
  | {
      ok: false;
      reason: PredictionWriteReason;
      effectiveStatus: SessionStatus;
      invalidBets?: BetKey[];
      missingBets?: BetKey[];
    };

/**
 * Single business validation for a prediction write, shared by the server
 * action and its tests. DB access is deliberately outside: the caller loads
 * the session, the season's active drivers and the session's odds, then maps
 * the returned external ids to database ids.
 */
export function validatePredictionWrite(input: {
  sessionType: SessionType;
  timing: SessionTiming;
  picks: DraftPicks;
  oddsPublished: boolean;
  allowedDriverIds: ReadonlySet<string>;
  oddsDriverIds: ReadonlySet<string>;
  now: Date;
}): PredictionWriteDecision {
  const permission = checkPredictionWrite(input.timing, input.now);
  if (!permission.writable) {
    return {
      ok: false,
      reason: permission.reason,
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

  const invalidBets = invalidBetsForSession(input.sessionType, input.picks);
  if (invalidBets.length > 0) {
    return {
      ok: false,
      reason: "INVALID_BETS",
      effectiveStatus: permission.effectiveStatus,
      invalidBets,
    };
  }

  const missingBets = missingRequiredBets(input.sessionType, input.picks);
  if (missingBets.length > 0) {
    return {
      ok: false,
      reason: "MISSING_PICKS",
      effectiveStatus: permission.effectiveStatus,
      missingBets,
    };
  }

  // A driver may only appear once in the ordered Top 10. Missing bets are
  // excluded above, so the required values are strings here.
  const positions = POSITION_BETS.map((bet) => input.picks[bet]).filter(
    (driverId): driverId is string => Boolean(driverId),
  );
  if (new Set(positions).size !== positions.length) {
    return {
      ok: false,
      reason: "DUPLICATE_PODIUM",
      effectiveStatus: permission.effectiveStatus,
    };
  }

  for (const bet of BET_KEYS) {
    const driverId = input.picks[bet];
    if (!driverId) continue;

    if (!input.allowedDriverIds.has(driverId)) {
      return {
        ok: false,
        reason: "UNKNOWN_DRIVER",
        effectiveStatus: permission.effectiveStatus,
      };
    }
    if (!input.oddsDriverIds.has(driverId)) {
      return {
        ok: false,
        reason: "MISSING_ODDS",
        effectiveStatus: permission.effectiveStatus,
      };
    }
  }

  return { ok: true, picks: { ...input.picks } };
}
