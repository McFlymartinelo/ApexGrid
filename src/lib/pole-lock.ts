import type { SessionType } from "./domain";
import { parseExtraSessionsJson } from "./practice-types";

/** The session whose winner is the pole of another one. */
export const POLE_SESSION: Partial<
  Record<SessionType, "QUALIFYING" | "SPRINT_QUALIFYING">
> = {
  RACE: "QUALIFYING",
  SPRINT: "SPRINT_QUALIFYING",
};

/**
 * A grid stays open until its own session starts, but its pole bet is decided
 * earlier: by qualifying for the race, by sprint qualifying for the sprint.
 * The pole pick is frozen when that session starts, otherwise the answer would
 * be known while the grid is still open. Null: no pole bet, or unknown time.
 */
export function poleLockAt(input: {
  type: SessionType;
  /** Sessions of the same Grand Prix. */
  sessions: readonly { type: SessionType; startsAtUtc: Date }[];
  /** Raw `grands_prix.extra_sessions_json`, when the session is missing. */
  extraSessionsJson: unknown;
}): Date | null {
  const poleSession = POLE_SESSION[input.type];
  if (!poleSession) return null;
  const session = input.sessions.find((item) => item.type === poleSession);
  if (session) return session.startsAtUtc;
  const extra = parseExtraSessionsJson(input.extraSessionsJson).find(
    (item) => item.type === poleSession,
  );
  return extra ? new Date(extra.startsAtUtc) : null;
}

export function isPoleLocked(lockAt: Date | null, now: Date): boolean {
  return lockAt !== null && now.getTime() >= lockAt.getTime();
}
