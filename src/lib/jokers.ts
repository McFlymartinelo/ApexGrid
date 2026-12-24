import type { SessionStatus, SessionType } from "./domain";
import { isLateSwapWindowOpen } from "./late-swap";
import { getEffectiveStatus } from "./session-status";

/**
 * V1.5 §1.2 — seasonal jokers. Pure rules and UI state; the transactional
 * activation lives in `jokers-service.ts`.
 */
export const JOKER_TYPES = [
  "DRS_DOUBLE",
  "SUPER_SOFT_DNF_SHIELD",
  "UNDERCUT_LATE_SWAP",
] as const;
export type JokerType = (typeof JOKER_TYPES)[number];

export const JOKER_LABELS: Record<JokerType, string> = {
  DRS_DOUBLE: "DRS ×2",
  SUPER_SOFT_DNF_SHIELD: "Bouclier DNF",
  UNDERCUT_LATE_SWAP: "Échange tardif",
};

export const JOKER_SESSIONS: Record<JokerType, readonly SessionType[]> = {
  DRS_DOUBLE: ["SPRINT_QUALIFYING", "QUALIFYING", "SPRINT", "RACE"],
  SUPER_SOFT_DNF_SHIELD: ["SPRINT", "RACE"],
  UNDERCUT_LATE_SWAP: ["RACE"],
};

export function isJokerAllowedForSession(
  type: JokerType,
  sessionType: SessionType,
): boolean {
  return JOKER_SESSIONS[type].includes(sessionType);
}

export type JokerActionError =
  | "SESSION_NOT_FOUND"
  | "NO_PREDICTION"
  | "INVALID_SESSION_TYPE"
  | "JOKER_ALREADY_USED"
  | "OTHER_JOKER_ON_SESSION"
  | "WINDOW_CLOSED"
  | "NOT_ACTIVE"
  | "NOT_CANCELABLE";

export type JokerEvaluation =
  | { ok: true }
  | { ok: false; error: JokerActionError };

function windowOpen(input: {
  status: SessionStatus;
  lockAtUtc: Date;
  now: Date;
}): boolean {
  if (input.now.getTime() >= input.lockAtUtc.getTime()) return false;
  return (
    getEffectiveStatus(
      { status: input.status, lockAtUtc: input.lockAtUtc },
      input.now,
    ) === "OPEN"
  );
}

/**
 * V1.5 §3.1 — all activation preconditions. The caller re-checks them inside
 * the transaction, after locking the session and the joker row.
 */
export function evaluateJokerActivation(input: {
  jokerType: JokerType;
  sessionType: SessionType;
  status: SessionStatus;
  lockAtUtc: Date;
  now: Date;
  hasPrediction: boolean;
  usedOnSessionId: string | null;
  otherJokerOnSession: boolean;
}): JokerEvaluation {
  if (!isJokerAllowedForSession(input.jokerType, input.sessionType)) {
    return { ok: false, error: "INVALID_SESSION_TYPE" };
  }
  if (input.usedOnSessionId !== null) {
    return { ok: false, error: "JOKER_ALREADY_USED" };
  }
  if (!windowOpen(input)) {
    return { ok: false, error: "WINDOW_CLOSED" };
  }
  if (input.otherJokerOnSession) {
    return { ok: false, error: "OTHER_JOKER_ON_SESSION" };
  }
  if (!input.hasPrediction) {
    return { ok: false, error: "NO_PREDICTION" };
  }
  return { ok: true };
}

/** Cancellation is only possible while the session is still OPEN. */
export function evaluateJokerDeactivation(input: {
  usedOnSessionId: string | null;
  sessionId: string;
  status: SessionStatus;
  lockAtUtc: Date;
  now: Date;
}): JokerEvaluation {
  if (input.usedOnSessionId !== input.sessionId) {
    return { ok: false, error: "NOT_ACTIVE" };
  }
  if (!windowOpen(input)) {
    return { ok: false, error: "NOT_CANCELABLE" };
  }
  return { ok: true };
}

export type JokerUiState =
  | "AVAILABLE"
  | "ACTIVE"
  | "USED"
  | "NOT_ALLOWED"
  | "WINDOW_CLOSED"
  | "OTHER_ACTIVE"
  | "NO_PREDICTION"
  /** Late swap: the activation window only opens at lock time (Phase 6). */
  | "WAITING_LOCK";

export type JokerView = {
  type: JokerType;
  state: JokerUiState;
  allowedHere: boolean;
  usedOnSessionId: string | null;
  activatable: boolean;
  cancelable: boolean;
  /** Late swap only: `[lock_at_utc, start − 5 min]` is currently open. */
  lateSwapOpen: boolean;
  reason: JokerActionError | null;
};

export function buildJokerView(input: {
  type: JokerType;
  sessionId: string;
  sessionType: SessionType;
  status: SessionStatus;
  lockAtUtc: Date;
  startsAtUtc: Date;
  now: Date;
  hasPrediction: boolean;
  usedOnSessionId: string | null;
  otherJokerOnSession: boolean;
}): JokerView {
  const allowedHere = isJokerAllowedForSession(input.type, input.sessionType);
  const open = windowOpen(input);
  const lateSwapOpen =
    input.type === "UNDERCUT_LATE_SWAP" &&
    isLateSwapWindowOpen({
      sessionType: input.sessionType,
      status: input.status,
      lockAtUtc: input.lockAtUtc,
      startsAtUtc: input.startsAtUtc,
      now: input.now,
    });
  const usedHere = input.usedOnSessionId === input.sessionId;
  const usedElsewhere =
    input.usedOnSessionId !== null && !usedHere;

  const activatable =
    allowedHere &&
    input.type !== "UNDERCUT_LATE_SWAP" &&
    input.usedOnSessionId === null &&
    !input.otherJokerOnSession &&
    input.hasPrediction &&
    open;
  const cancelable =
    usedHere && open && input.type !== "UNDERCUT_LATE_SWAP";

  let state: JokerUiState;
  let reason: JokerActionError | null = null;

  if (!allowedHere) {
    state = "NOT_ALLOWED";
    reason = "INVALID_SESSION_TYPE";
  } else if (usedHere) {
    state = "ACTIVE";
    if (!open) reason = "NOT_CANCELABLE";
  } else if (usedElsewhere) {
    state = "USED";
    reason = "JOKER_ALREADY_USED";
  } else if (input.type === "UNDERCUT_LATE_SWAP") {
    if (lateSwapOpen) {
      state = "AVAILABLE";
    } else if (input.now.getTime() < input.lockAtUtc.getTime()) {
      state = "WAITING_LOCK";
    } else {
      state = "WINDOW_CLOSED";
      reason = "WINDOW_CLOSED";
    }
  } else if (!open) {
    state = "WINDOW_CLOSED";
    reason = "WINDOW_CLOSED";
  } else if (input.otherJokerOnSession) {
    state = "OTHER_ACTIVE";
    reason = "OTHER_JOKER_ON_SESSION";
  } else if (!input.hasPrediction) {
    state = "NO_PREDICTION";
    reason = "NO_PREDICTION";
  } else {
    state = "AVAILABLE";
  }

  return {
    type: input.type,
    state,
    allowedHere,
    usedOnSessionId: input.usedOnSessionId,
    activatable,
    cancelable,
    lateSwapOpen,
    reason,
  };
}

export type JokerActionErrorCode =
  | JokerActionError
  | "UNAUTHENTICATED"
  | "INVALID_INPUT"
  | "RATE_LIMITED"
  | "INTERNAL";

export type JokerActionResult =
  | { ok: true }
  | {
      ok: false;
      error: JokerActionErrorCode;
      retryAfterSeconds?: number;
    };

export const JOKER_ERROR_MESSAGES: Record<JokerActionError, string> = {
  SESSION_NOT_FOUND: "Cette séance est introuvable.",
  NO_PREDICTION: "Enregistre d'abord ta grille pour activer un joker.",
  INVALID_SESSION_TYPE: "Ce joker n'est pas disponible sur cette séance.",
  JOKER_ALREADY_USED: "Ce joker a déjà été utilisé cette saison.",
  OTHER_JOKER_ON_SESSION: "Un seul joker par séance et par joueur.",
  WINDOW_CLOSED: "Les pronostics sont fermés, le joker ne peut plus être posé.",
  NOT_ACTIVE: "Ce joker n'est pas actif sur cette séance.",
  NOT_CANCELABLE: "Les pronostics sont fermés, tu ne peux plus annuler ce joker.",
};
