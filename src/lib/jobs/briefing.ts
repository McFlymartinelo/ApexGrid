import { and, asc, desc, eq, gte } from "drizzle-orm";

import { getDb } from "../db";
import { circuitInsights, grandsPrix, seasons } from "../db/schema";
import { openF1HistoryEnabled } from "../flags";
import { normalizeCircuitWinners } from "../insights";
import { fetchJolpica } from "../jolpica/client";
import { circuitWinnersResponseSchema } from "../jolpica/schemas";
import { buildCircuitBriefing } from "../race-intelligence/aggregate";
import {
  fetchOvertakes,
  fetchPit,
  fetchStints,
  fetchWeather,
  resolveSessionKey,
} from "../race-intelligence/openf1-blocks";
import { saveCircuitBriefing } from "../race-intelligence/service";
import type {
  CircuitBriefingView,
  OvertakeRow,
  PitRow,
  StintRow,
  WeatherSample,
} from "../race-intelligence/types";

/** V3 — weekly briefing for the next Grand Prix's circuit. */

const BRIEFING_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type CircuitBriefingJobResult = {
  circuitKey: string | null;
  refreshed: boolean;
  editions: number;
  skipped?: "NO_GP" | "NO_HISTORY" | "FRESH" | "FAILED" | "HISTORY_DISABLED";
};

async function targetCircuitKey(now: Date): Promise<string | null> {
  const db = getDb();

  const [next] = await db
    .select({ circuitKey: grandsPrix.circuitExternalId })
    .from(grandsPrix)
    .innerJoin(seasons, eq(grandsPrix.seasonId, seasons.id))
    .where(and(eq(seasons.isActive, true), gte(grandsPrix.endsAtUtc, now)))
    .orderBy(asc(grandsPrix.startsAtUtc))
    .limit(1);

  if (next?.circuitKey) return next.circuitKey;

  const [last] = await db
    .select({ circuitKey: grandsPrix.circuitExternalId })
    .from(grandsPrix)
    .innerJoin(seasons, eq(grandsPrix.seasonId, seasons.id))
    .where(eq(seasons.isActive, true))
    .orderBy(desc(grandsPrix.startsAtUtc))
    .limit(1);

  return last?.circuitKey ?? null;
}

async function loadBriefingAge(circuitKey: string): Promise<Date | null> {
  const db = getDb();
  const [row] = await db
    .select({ updatedAtUtc: circuitInsights.updatedAtUtc })
    .from(circuitInsights)
    .where(eq(circuitInsights.circuitKey, circuitKey))
    .limit(1);
  return row?.updatedAtUtc ?? null;
}

async function safe<T>(loader: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await loader();
  } catch (error) {
    console.warn(
      "[race-intel] briefing source unavailable:",
      error instanceof Error ? error.message : "unknown error",
    );
    return fallback;
  }
}

export async function refreshCircuitBriefing(
  circuitKey: string,
): Promise<CircuitBriefingView | null> {
  const data = await fetchJolpica(
    `circuits/${encodeURIComponent(circuitKey)}/results/1.json?limit=100`,
    circuitWinnersResponseSchema,
  );
  const winners = normalizeCircuitWinners(data.MRData.RaceTable.Races, 3);
  if (winners.length === 0) return null;

  const editions: {
    weather: WeatherSample[];
    stints: StintRow[];
    pit: PitRow[];
    overtakes: OvertakeRow[];
  }[] = [];

  for (const winner of winners) {
    const sessionKey = await safe(
      () =>
        resolveSessionKey({
          year: winner.year,
          startsAtUtc: winner.startsAtUtc,
        }),
      null,
    );
    if (sessionKey === null) continue;

    const weather = await safe(() => fetchWeather(sessionKey), []);
    const stints = await safe(() => fetchStints(sessionKey), []);
    const pit = await safe(() => fetchPit(sessionKey), []);
    const overtakes = await safe(() => fetchOvertakes(sessionKey), []);

    if (stints.length === 0 && weather.length === 0 && pit.length === 0) {
      continue;
    }
    editions.push({ weather, stints, pit, overtakes });
  }

  if (editions.length === 0) return null;

  const briefing = buildCircuitBriefing({ editions });
  await saveCircuitBriefing(circuitKey, briefing);
  return briefing;
}

export async function runCircuitBriefingJob(
  options: { force?: boolean; now?: Date } = {},
): Promise<CircuitBriefingJobResult> {
  if (!openF1HistoryEnabled()) {
    return {
      circuitKey: null,
      refreshed: false,
      editions: 0,
      skipped: "HISTORY_DISABLED",
    };
  }

  const now = options.now ?? new Date();
  const circuitKey = await targetCircuitKey(now);
  if (!circuitKey) {
    return { circuitKey: null, refreshed: false, editions: 0, skipped: "NO_GP" };
  }

  if (!options.force) {
    const updatedAt = await loadBriefingAge(circuitKey);
    if (updatedAt && now.getTime() - updatedAt.getTime() < BRIEFING_TTL_MS) {
      return {
        circuitKey,
        refreshed: false,
        editions: 0,
        skipped: "FRESH",
      };
    }
  }

  try {
    const briefing = await refreshCircuitBriefing(circuitKey);
    if (!briefing) {
      return {
        circuitKey,
        refreshed: false,
        editions: 0,
        skipped: "NO_HISTORY",
      };
    }
    return {
      circuitKey,
      refreshed: true,
      editions: briefing.editions,
    };
  } catch (error) {
    console.warn(
      `[race-intel] briefing failed for ${circuitKey}:`,
      error instanceof Error ? error.message : "unknown error",
    );
    return {
      circuitKey,
      refreshed: false,
      editions: 0,
      skipped: "FAILED",
    };
  }
}
