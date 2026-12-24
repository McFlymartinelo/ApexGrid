import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";

import { getDb } from "../../db";
import { drivers, grandsPrix, liveState, sessions } from "../../db/schema";
import type { SessionType } from "../../domain";
import { notifyLiveUpdate } from "../notify";
import { ingestLiveSnapshot } from "../service";
import { readF1Feed } from "./connection";
import {
  buildF1Snapshot,
  f1ScoringKey,
  isF1SessionOver,
  matchesF1Session,
  readF1SessionInfo,
  type F1Topics,
} from "./state";

/**
 * Follows one race or sprint on the official F1 live timing, from its start to
 * the end of the session. Only the live tables, the session key and the LIVE →
 * PROVISIONAL status are written; official results still come from Jolpica.
 */

const PUBLISH_INTERVAL_MS = 5_000;
const RECONNECT_MIN_MS = 2_000;
const RECONNECT_MAX_MS = 60_000;
/** The live is flagged as disturbed after this long without the feed. */
const STALE_AFTER_MS = 60_000;
/** A stopped race can finish well after its scheduled end. */
const OVERRUN_MS = 2 * 60 * 60 * 1000;

export type F1LiveSession = {
  id: string;
  type: SessionType;
  seasonId: string;
  startsAtUtc: Date;
  endsAtUtc: Date;
};

/** The race or sprint that should be on track now, if any. */
export async function findF1LiveSession(
  now: Date = new Date(),
): Promise<F1LiveSession | null> {
  const [row] = await getDb()
    .select({
      id: sessions.id,
      type: sessions.type,
      seasonId: grandsPrix.seasonId,
      startsAtUtc: sessions.startsAtUtc,
      endsAtUtc: sessions.endsAtUtc,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(
      and(
        inArray(sessions.type, ["RACE", "SPRINT"]),
        inArray(sessions.status, ["OPEN", "LOCKED", "LIVE"]),
        lte(sessions.startsAtUtc, now),
        gte(sessions.endsAtUtc, new Date(now.getTime() - OVERRUN_MS)),
      ),
    )
    .orderBy(asc(sessions.startsAtUtc))
    .limit(1);
  return row ?? null;
}

async function loadNumberByCode(
  seasonId: string,
): Promise<Map<string, number>> {
  const rows = await getDb()
    .select({ code: drivers.code, number: drivers.number })
    .from(drivers)
    .where(and(eq(drivers.seasonId, seasonId), eq(drivers.isActive, true)));
  return new Map(
    rows.flatMap((row) =>
      row.number === null ? [] : [[row.code.toUpperCase(), row.number]],
    ),
  );
}

async function markStale(sessionId: string): Promise<void> {
  const now = new Date();
  const updated = await getDb()
    .update(liveState)
    .set({ health: "DEGRADED", updatedAt: now })
    .where(eq(liveState.sessionId, sessionId))
    .returning({ sessionId: liveState.sessionId });
  if (updated.length > 0) {
    await notifyLiveUpdate({ sessionId, version: now.getTime() });
  }
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });
}

export type F1LiveOutcome =
  /** The feed announced the end of the session. */
  | "FINISHED"
  /** The official result is already there, or the session was removed. */
  | "TAKEN_OVER"
  | "TIMED_OUT"
  | "ABORTED";

export async function runF1LiveSession(
  session: F1LiveSession,
  options: { signal: AbortSignal; url?: string; publishIntervalMs?: number },
): Promise<F1LiveOutcome> {
  const db = getDb();
  const numberByCode = await loadNumberByCode(session.seasonId);
  const intervalMs = options.publishIntervalMs ?? PUBLISH_INTERVAL_MS;
  const deadline = session.endsAtUtc.getTime() + OVERRUN_MS;

  const connection = new AbortController();
  const stop = () => connection.abort();
  options.signal.addEventListener("abort", stop);
  if (options.signal.aborted) stop();

  // Latest state not published yet.
  let pending: F1Topics | null = null;
  let receivedAt = Date.now();
  let stale = false;
  let publishedKey: string | null = null;
  const warnedCodes = new Set<string>();

  const reading = (async () => {
    let delayMs = RECONNECT_MIN_MS;
    while (!connection.signal.aborted) {
      try {
        await readF1Feed({
          signal: connection.signal,
          url: options.url,
          onTopics: (topics) => {
            pending = topics;
            receivedAt = Date.now();
            delayMs = RECONNECT_MIN_MS;
          },
        });
      } catch (error) {
        console.warn(
          `[live] ${error instanceof Error ? error.message : "F1 live feed failed."} Retrying in ${delayMs / 1000}s.`,
        );
        await wait(delayMs, connection.signal);
        delayMs = Math.min(delayMs * 2, RECONNECT_MAX_MS);
      }
    }
  })();

  const publish = async (topics: F1Topics): Promise<boolean> => {
    const info = readF1SessionInfo(topics);
    if (!matchesF1Session(info, session)) return false;
    const built = buildF1Snapshot(topics, numberByCode);
    if (!built) return false;

    for (const code of built.unknownCodes) {
      if (warnedCodes.has(code)) continue;
      warnedCodes.add(code);
      console.warn(`[live] unknown driver ${code}: left out of the live.`);
    }

    // Only claimed once real data is there: without the feed, the session keeps
    // its usual LOCKED → PROVISIONAL path.
    await db
      .update(sessions)
      .set({ status: "LIVE", openf1SessionKey: info.key })
      .where(
        and(
          eq(sessions.id, session.id),
          inArray(sessions.status, ["OPEN", "LOCKED"]),
        ),
      );

    const key = f1ScoringKey(built.snapshot);
    const result = await ingestLiveSnapshot({
      sessionId: session.id,
      snapshot: built.snapshot,
      rescore: key !== publishedKey,
    });
    if (result.ok) publishedKey = key;
    return isF1SessionOver(topics);
  };

  try {
    while (!options.signal.aborted) {
      if (Date.now() > deadline) return "TIMED_OUT";

      const [current] = await db
        .select({ status: sessions.status })
        .from(sessions)
        .where(eq(sessions.id, session.id))
        .limit(1);
      if (
        !current ||
        current.status === "PROVISIONAL" ||
        current.status === "FINAL"
      ) {
        return "TAKEN_OVER";
      }

      const topics = pending;
      pending = null;
      if (topics) {
        stale = false;
        if (await publish(topics)) {
          await db
            .update(sessions)
            .set({ status: "PROVISIONAL" })
            .where(
              and(eq(sessions.id, session.id), eq(sessions.status, "LIVE")),
            );
          return "FINISHED";
        }
      } else if (!stale && Date.now() - receivedAt > STALE_AFTER_MS) {
        stale = true;
        await markStale(session.id);
      }

      await wait(intervalMs, options.signal);
    }
    return "ABORTED";
  } finally {
    options.signal.removeEventListener("abort", stop);
    connection.abort();
    await reading;
  }
}
