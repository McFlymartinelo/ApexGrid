import { z } from "zod";

import {
  detectSafetyCarDeployment,
  type RaceControlMessage,
} from "../paddock";
import { getOpenF1Client, type OpenF1Client } from "./client";

/**
 * V2 Lot A §2.2 — historical Safety-Car resolution.
 *
 * One `sessions` call (to find the OpenF1 `session_key` of the race) and one
 * `race_control` call. Sessions are matched by start time, not by name: OpenF1
 * circuit names do not use the Jolpica `circuitId`.
 */

const sessionSchema = z.object({
  session_key: z.number().int(),
  session_name: z.string(),
  session_type: z.string().nullish(),
  date_start: z.string(),
  date_end: z.string().nullish(),
  circuit_short_name: z.string().nullish(),
  location: z.string().nullish(),
  meeting_key: z.number().int().nullish(),
  year: z.number().int().nullish(),
});

const sessionsSchema = z.array(sessionSchema);

const raceControlSchema = z.array(
  z.object({
    category: z.string().nullish(),
    message: z.string().nullish(),
    flag: z.string().nullish(),
    date: z.string().nullish(),
    session_key: z.number().int().nullish(),
  }),
);

export type OpenF1RaceSession = z.infer<typeof sessionSchema>;

/** Races start within minutes of the Jolpica time; a day is a safe bound. */
const DEFAULT_MATCH_TOLERANCE_MS = 12 * 60 * 60 * 1000;

/**
 * The session list of a year is stable and shared by every race resolution:
 * caching it halves the number of calls on a results-job backfill.
 */
const SESSION_CACHE_TTL_MS = 30 * 60 * 1000;
const sessionCache = new WeakMap<
  OpenF1Client,
  Map<number, { expiresAt: number; sessions: OpenF1RaceSession[] }>
>();

/** Exported so other historical feeds (practices) share the same cache. */
export async function loadOpenF1Sessions(
  year: number,
  client: OpenF1Client,
): Promise<OpenF1RaceSession[]> {
  let cache = sessionCache.get(client);
  if (!cache) {
    cache = new Map();
    sessionCache.set(client, cache);
  }

  const cached = cache.get(year);
  if (cached && cached.expiresAt > Date.now()) return cached.sessions;

  const sessions = await client.fetchJson(
    `/sessions?year=${year}`,
    sessionsSchema,
  );
  cache.set(year, {
    expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
    sessions,
  });
  return sessions;
}

function isRaceSession(session: OpenF1RaceSession): boolean {
  return (
    session.session_name.trim().toLowerCase() === "race" ||
    (session.session_type ?? "").trim().toLowerCase() === "race"
  );
}

/**
 * Picks the race session whose `date_start` is closest to the official start.
 * Returns null when no race is close enough (e.g. a future weekend or a
 * cancelled GP).
 */
export function pickClosestRaceSession(
  sessions: readonly OpenF1RaceSession[],
  startsAtUtc: Date,
  toleranceMs = DEFAULT_MATCH_TOLERANCE_MS,
): OpenF1RaceSession | null {
  const target = startsAtUtc.getTime();
  if (Number.isNaN(target)) {
    throw new Error("Invalid race start date.");
  }

  let best: { session: OpenF1RaceSession; diff: number } | null = null;

  for (const session of sessions) {
    if (!isRaceSession(session)) continue;
    const start = Date.parse(session.date_start);
    if (Number.isNaN(start)) continue;
    const diff = Math.abs(start - target);
    if (diff > toleranceMs) continue;
    if (!best || diff < best.diff) {
      best = { session, diff };
    }
  }

  return best?.session ?? null;
}

export type HistoricalSafetyCarResolution =
  | {
      status: "RESOLVED";
      safetyCarDeployed: boolean;
      sessionKey: number;
      messageCount: number;
    }
  | {
      status: "UNAVAILABLE";
      reason: "NO_SESSION" | "FETCH_FAILED";
      message?: string;
    };

/**
 * §2.2 — a real Safety Car counts, a VSC does not. Never throws: an unavailable
 * feed leaves the event pending so the admin can enter it manually.
 */
export async function resolveHistoricalSafetyCar(
  input: { year: number; startsAtUtc: Date },
  client: OpenF1Client = getOpenF1Client(),
): Promise<HistoricalSafetyCarResolution> {
  try {
    const sessions = await loadOpenF1Sessions(input.year, client);
    const race = pickClosestRaceSession(sessions, input.startsAtUtc);
    if (!race) {
      return { status: "UNAVAILABLE", reason: "NO_SESSION" };
    }

    const messages = await client.fetchJson(
      `/race_control?session_key=${race.session_key}`,
      raceControlSchema,
    );

    return {
      status: "RESOLVED",
      safetyCarDeployed: detectSafetyCarDeployment(
        messages as readonly RaceControlMessage[],
      ),
      sessionKey: race.session_key,
      messageCount: messages.length,
    };
  } catch (error) {
    return {
      status: "UNAVAILABLE",
      reason: "FETCH_FAILED",
      message:
        error instanceof Error ? error.message : "OpenF1 history unavailable.",
    };
  }
}
