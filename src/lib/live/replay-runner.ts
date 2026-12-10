import { eq } from "drizzle-orm";

import { getDb } from "../db";
import { liveState, sessions } from "../db/schema";
import { getReplayFixture } from "./fixtures";
import { pollLiveSource } from "./ingestion";
import { createReplaySource, type LiveSource } from "./replay";
import { LiveCircuitBreaker } from "./resilience";
import { ingestLiveSnapshot, type LiveIngestResult } from "./service";

/**
 * V2 Lot C — one accelerated replay step.
 *
 * The source cursor is kept in memory for the worker process. A restart simply
 * restarts the fixture; the live tables are overwritten on the next snapshot.
 */

const sources = new Map<string, LiveSource>();
const breakers = new Map<string, LiveCircuitBreaker>();

export type AdvanceReplayResult =
  | { done: true; sessionId: string }
  | {
      done: false;
      sessionId: string;
      ingest: LiveIngestResult;
    };

export async function advanceLiveReplay(
  sessionId: string,
  fixtureKey: string,
): Promise<AdvanceReplayResult> {
  const fixture = getReplayFixture(fixtureKey);
  if (!fixture) {
    throw new Error(`Unknown live replay fixture: ${fixtureKey}`);
  }

  const db = getDb();
  const [session] = await db
    .select({ status: sessions.status })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!session) {
    sources.delete(sessionId);
    throw new Error(`Live replay session not found: ${sessionId}`);
  }

  if (session.status === "FINAL" || session.status === "PROVISIONAL") {
    sources.delete(sessionId);
    return { done: true, sessionId };
  }

  let source = sources.get(sessionId);
  if (!source) {
    source = createReplaySource(fixture);
    sources.set(sessionId, source);
  }

  let breaker = breakers.get(sessionId);
  if (!breaker) {
    breaker = new LiveCircuitBreaker({
      failureThreshold: 3,
      cooldownMs: 30_000,
    });
    breakers.set(sessionId, breaker);
  }

  const polled = await pollLiveSource(source, {
    breaker,
    timeoutMs: 5_000,
    retry: { attempts: 2, baseDelayMs: 200, jitter: () => 1 },
  });

  if (!polled.ok) {
    await db
      .update(liveState)
      .set({ health: "BLOCKED", updatedAt: new Date() })
      .where(eq(liveState.sessionId, sessionId));

    return {
      done: false,
      sessionId,
      ingest: {
        ok: false,
        health: "BLOCKED",
        complete: false,
        unmappedDriverNumbers: [],
        scored: 0,
        leagues: 0,
        reason: "SOURCE_UNAVAILABLE",
      },
    };
  }

  const snapshot = polled.snapshot;
  if (!snapshot) {
    sources.delete(sessionId);
    breakers.delete(sessionId);
    if (session.status === "LIVE") {
      await db
        .update(sessions)
        .set({ status: "PROVISIONAL" })
        .where(eq(sessions.id, sessionId));
    }
    return { done: true, sessionId };
  }

  if (session.status !== "LIVE") {
    await db
      .update(sessions)
      .set({
        status: "LIVE",
        openf1SessionKey: fixture.sessionKey,
      })
      .where(eq(sessions.id, sessionId));
  }

  const ingest = await ingestLiveSnapshot({ sessionId, snapshot });
  return { done: false, sessionId, ingest };
}

/** Tests and the dev script can reset a replay without restarting the worker. */
export function resetLiveReplay(sessionId: string): void {
  sources.delete(sessionId);
  breakers.delete(sessionId);
}
