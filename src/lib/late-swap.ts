import type { SessionStatus, SessionType } from "./domain";
import {
  SWAP_CLOSE_BEFORE_START_MIN,
  getEffectiveStatus,
} from "./session-status";

/** V1.5 §3.3 — podium slot replaced by the late swap. */
export const LATE_SWAP_SLOTS = ["p1", "p2", "p3"] as const;
export type LateSwapSlot = (typeof LATE_SWAP_SLOTS)[number];

export function lateSwapCloseAt(startsAtUtc: Date): Date {
  return new Date(
    startsAtUtc.getTime() - SWAP_CLOSE_BEFORE_START_MIN * 60_000,
  );
}

/**
 * The window is `[lock_at_utc, starts_at_utc − 5 min]`, both bounds included.
 * The race must effectively be LOCKED: a PROVISIONAL/FINAL race is closed.
 *
 * Races now lock at their start, so this window never opens on the calendar:
 * the podium stays freely editable instead.
 */
export function isLateSwapWindowOpen(input: {
  sessionType: SessionType;
  status: SessionStatus;
  lockAtUtc: Date;
  startsAtUtc: Date;
  now: Date;
}): boolean {
  if (input.sessionType !== "RACE") return false;

  const now = input.now.getTime();
  if (now < input.lockAtUtc.getTime()) return false;
  if (now > lateSwapCloseAt(input.startsAtUtc).getTime()) return false;

  return (
    getEffectiveStatus(
      { status: input.status, lockAtUtc: input.lockAtUtc },
      input.now,
    ) === "LOCKED"
  );
}

/** False when the race locks too late for a swap window to exist. */
export function hasLateSwapWindow(input: {
  lockAtUtc: Date;
  startsAtUtc: Date;
}): boolean {
  return input.lockAtUtc <= lateSwapCloseAt(input.startsAtUtc);
}

export type LateSwapError =
  | "INVALID_SESSION_TYPE"
  | "WINDOW_CLOSED"
  | "JOKER_ALREADY_USED"
  | "OTHER_JOKER_ON_SESSION"
  | "NO_PREDICTION"
  | "SAME_DRIVER"
  | "DRIVER_ALREADY_ON_PODIUM"
  | "UNKNOWN_DRIVER"
  | "MISSING_ODDS";

export type LateSwapEvaluation =
  | { ok: true }
  | { ok: false; error: LateSwapError };

/**
 * V1.5 §3.3 — all late-swap preconditions. Replayed inside the transaction
 * after locking the session and the joker row.
 */
export function evaluateLateSwap(input: {
  sessionType: SessionType;
  status: SessionStatus;
  lockAtUtc: Date;
  startsAtUtc: Date;
  now: Date;
  hasPrediction: boolean;
  usedOnSessionId: string | null;
  otherJokerOnSession: boolean;
  oldDriverId: string;
  newDriverId: string;
  podiumDriverIds: readonly string[];
  knownDriverIds: ReadonlySet<string>;
  oddsDriverIds: ReadonlySet<string>;
}): LateSwapEvaluation {
  if (input.sessionType !== "RACE") {
    return { ok: false, error: "INVALID_SESSION_TYPE" };
  }
  if (
    !isLateSwapWindowOpen({
      sessionType: input.sessionType,
      status: input.status,
      lockAtUtc: input.lockAtUtc,
      startsAtUtc: input.startsAtUtc,
      now: input.now,
    })
  ) {
    return { ok: false, error: "WINDOW_CLOSED" };
  }
  if (input.usedOnSessionId !== null) {
    return { ok: false, error: "JOKER_ALREADY_USED" };
  }
  if (input.otherJokerOnSession) {
    return { ok: false, error: "OTHER_JOKER_ON_SESSION" };
  }
  if (!input.hasPrediction) {
    return { ok: false, error: "NO_PREDICTION" };
  }
  if (!input.knownDriverIds.has(input.newDriverId)) {
    return { ok: false, error: "UNKNOWN_DRIVER" };
  }
  if (input.oldDriverId === input.newDriverId) {
    return { ok: false, error: "SAME_DRIVER" };
  }
  if (input.podiumDriverIds.includes(input.newDriverId)) {
    return { ok: false, error: "DRIVER_ALREADY_ON_PODIUM" };
  }
  if (!input.oddsDriverIds.has(input.newDriverId)) {
    return { ok: false, error: "MISSING_ODDS" };
  }
  return { ok: true };
}

export type LateSwapActionErrorCode =
  | LateSwapError
  | "SESSION_NOT_FOUND"
  | "UNAUTHENTICATED"
  | "INVALID_INPUT"
  | "RATE_LIMITED"
  | "INTERNAL";

export type LateSwapActionResult =
  | {
      ok: true;
      detail: { slot: LateSwapSlot; oldCode: string; newCode: string };
    }
  | {
      ok: false;
      error: LateSwapActionErrorCode;
      retryAfterSeconds?: number;
    };

export const LATE_SWAP_ERROR_MESSAGES: Record<LateSwapError, string> = {
  INVALID_SESSION_TYPE: "L'échange tardif est réservé à la course.",
  WINDOW_CLOSED:
    "La fenêtre est fermée : de 5 min avant le départ, l'échange est impossible.",
  JOKER_ALREADY_USED: "L'échange tardif a déjà été utilisé cette saison.",
  OTHER_JOKER_ON_SESSION: "Un autre joker est déjà actif sur cette séance.",
  NO_PREDICTION: "Aucune grille enregistrée sur cette séance.",
  SAME_DRIVER: "Choisis un autre pilote que celui déjà présent.",
  DRIVER_ALREADY_ON_PODIUM:
    "Ce pilote est déjà sur ton podium : un seul remplacement autorisé.",
  UNKNOWN_DRIVER: "Ce pilote n'est pas disponible cette saison.",
  MISSING_ODDS: "Ce pilote n'a pas de cote podium pour cette séance.",
};
