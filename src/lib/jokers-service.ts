import { and, eq, isNull, ne } from "drizzle-orm";

import { getDb } from "./db";
import {
  grandsPrix,
  predictions,
  seasonJokers,
  sessionResults,
  sessions,
} from "./db/schema";
import {
  JOKER_TYPES,
  evaluateJokerActivation,
  evaluateJokerDeactivation,
  type JokerActionError,
  type JokerType,
} from "./jokers";

type Db = ReturnType<typeof getDb>;

export type JokerServiceError =
  | JokerActionError
  | "INTERNAL"
  | "SESSION_HAS_RESULT";

export type JokerServiceResult =
  | { ok: true; refunded?: number }
  | { ok: false; error: JokerServiceError };

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

/**
 * V1.5 §2.1 — creates the three seasonal rows on demand. Safe to call on every
 * activation: `ON CONFLICT DO NOTHING` keeps it idempotent.
 */
export async function ensureSeasonJokers(
  executor: Db,
  userId: string,
  seasonId: string,
): Promise<void> {
  await executor
    .insert(seasonJokers)
    .values(
      JOKER_TYPES.map((type) => ({
        userId,
        seasonId,
        type,
      })),
    )
    .onConflictDoNothing();
}

/**
 * V1.5 §3.1 — transactional activation:
 * lock session → lock joker → re-check effective status/type/grid/other joker
 * → atomic UPDATE guarded by `used_on_session_id IS NULL`.
 */
export async function activateJoker(input: {
  userId: string;
  sessionId: string;
  type: JokerType;
  now?: Date;
}): Promise<JokerServiceResult> {
  // Phase 6 owns the late-swap write path (`applyLateSwap`).
  if (input.type === "UNDERCUT_LATE_SWAP") {
    return { ok: false, error: "INVALID_SESSION_TYPE" };
  }

  const db = getDb();
  const now = input.now ?? new Date();

  try {
    return await db.transaction(async (tx): Promise<JokerServiceResult> => {
      const executor = tx as unknown as Db;

      const [session] = await executor
        .select()
        .from(sessions)
        .where(eq(sessions.id, input.sessionId))
        .for("update");
      if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };

      const [grandPrix] = await executor
        .select({ seasonId: grandsPrix.seasonId })
        .from(grandsPrix)
        .where(eq(grandsPrix.id, session.grandPrixId))
        .limit(1);
      if (!grandPrix) return { ok: false, error: "SESSION_NOT_FOUND" };

      await ensureSeasonJokers(executor, input.userId, grandPrix.seasonId);

      const [joker] = await executor
        .select()
        .from(seasonJokers)
        .where(
          and(
            eq(seasonJokers.userId, input.userId),
            eq(seasonJokers.seasonId, grandPrix.seasonId),
            eq(seasonJokers.type, input.type),
          ),
        )
        .for("update");
      if (!joker) return { ok: false, error: "INTERNAL" };

      const [prediction] = await executor
        .select({ id: predictions.id })
        .from(predictions)
        .where(
          and(
            eq(predictions.userId, input.userId),
            eq(predictions.sessionId, session.id),
          ),
        )
        .limit(1);

      const [other] = await executor
        .select({ id: seasonJokers.id })
        .from(seasonJokers)
        .where(
          and(
            eq(seasonJokers.userId, input.userId),
            eq(seasonJokers.usedOnSessionId, session.id),
            ne(seasonJokers.id, joker.id),
          ),
        )
        .limit(1);

      const evaluation = evaluateJokerActivation({
        jokerType: input.type,
        sessionType: session.type,
        status: session.status,
        lockAtUtc: session.lockAtUtc,
        now,
        hasPrediction: prediction !== undefined,
        usedOnSessionId: joker.usedOnSessionId,
        otherJokerOnSession: other !== undefined,
      });
      if (!evaluation.ok) return evaluation;

      const updated = await executor
        .update(seasonJokers)
        .set({ usedOnSessionId: session.id, activatedAtUtc: now })
        .where(
          and(
            eq(seasonJokers.id, joker.id),
            isNull(seasonJokers.usedOnSessionId),
          ),
        )
        .returning({ id: seasonJokers.id });

      if (updated.length === 0) {
        return { ok: false, error: "JOKER_ALREADY_USED" };
      }
      return { ok: true };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, error: "OTHER_JOKER_ON_SESSION" };
    }
    console.error(
      "[jokers] activate failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}

/** V1.5 §3.1 — cancellation, only while the session is still OPEN. */
export async function deactivateJoker(input: {
  userId: string;
  sessionId: string;
  type: JokerType;
  now?: Date;
}): Promise<JokerServiceResult> {
  // V1.5 §1.2 — the late swap is irreversible from the moment it is applied.
  if (input.type === "UNDERCUT_LATE_SWAP") {
    return { ok: false, error: "NOT_CANCELABLE" };
  }

  const db = getDb();
  const now = input.now ?? new Date();

  try {
    return await db.transaction(async (tx): Promise<JokerServiceResult> => {
      const executor = tx as unknown as Db;

      const [session] = await executor
        .select()
        .from(sessions)
        .where(eq(sessions.id, input.sessionId))
        .for("update");
      if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };

      const [grandPrix] = await executor
        .select({ seasonId: grandsPrix.seasonId })
        .from(grandsPrix)
        .where(eq(grandsPrix.id, session.grandPrixId))
        .limit(1);
      if (!grandPrix) return { ok: false, error: "SESSION_NOT_FOUND" };

      await ensureSeasonJokers(executor, input.userId, grandPrix.seasonId);

      const [joker] = await executor
        .select()
        .from(seasonJokers)
        .where(
          and(
            eq(seasonJokers.userId, input.userId),
            eq(seasonJokers.seasonId, grandPrix.seasonId),
            eq(seasonJokers.type, input.type),
          ),
        )
        .for("update");
      if (!joker) return { ok: false, error: "INTERNAL" };

      const evaluation = evaluateJokerDeactivation({
        usedOnSessionId: joker.usedOnSessionId,
        sessionId: session.id,
        status: session.status,
        lockAtUtc: session.lockAtUtc,
        now,
      });
      if (!evaluation.ok) return evaluation;

      const updated = await executor
        .update(seasonJokers)
        .set({
          usedOnSessionId: null,
          activatedAtUtc: null,
          payloadJson: null,
        })
        .where(
          and(
            eq(seasonJokers.id, joker.id),
            eq(seasonJokers.usedOnSessionId, session.id),
          ),
        )
        .returning({ id: seasonJokers.id });

      if (updated.length === 0) {
        return { ok: false, error: "NOT_ACTIVE" };
      }
      return { ok: true };
    });
  } catch (error) {
    console.error(
      "[jokers] deactivate failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}

/**
 * V1.5 §1.2 — a cancelled session (no stored result) gives its jokers back.
 * Admin-only action, transactional and idempotent.
 */
export async function refundJokersForCancelledSession(input: {
  sessionId: string;
}): Promise<JokerServiceResult> {
  const db = getDb();

  try {
    return await db.transaction(async (tx): Promise<JokerServiceResult> => {
      const executor = tx as unknown as Db;

      const [session] = await executor
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.id, input.sessionId))
        .for("update");
      if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };

      const [result] = await executor
        .select({ id: sessionResults.id })
        .from(sessionResults)
        .where(eq(sessionResults.sessionId, session.id))
        .limit(1);
      if (result) {
        return { ok: false, error: "SESSION_HAS_RESULT" };
      }

      const refunded = await executor
        .update(seasonJokers)
        .set({
          usedOnSessionId: null,
          activatedAtUtc: null,
          payloadJson: null,
        })
        .where(eq(seasonJokers.usedOnSessionId, session.id))
        .returning({ id: seasonJokers.id });

      return { ok: true, refunded: refunded.length };
    });
  } catch (error) {
    console.error(
      "[jokers] refund failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}
