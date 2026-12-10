import { and, desc, eq, isNotNull } from "drizzle-orm";

import { getDb } from "./db";
import { circuitInsights, grandsPrix, seasons } from "./db/schema";
import {
  computeSafetyCarRatePct,
  normalizeCircuitWinners,
  type CircuitWinnerEdition,
} from "./insights";
import { fetchJolpica } from "./jolpica/client";
import { circuitWinnersResponseSchema } from "./jolpica/schemas";
import { resolveHistoricalSafetyCar } from "./openf1/history";

/**
 * V2 Lot A §2.1 — weekly, idempotent refresh of the circuit context.
 *
 * Winners come from Jolpica; the Safety-Car rate comes from the historical
 * OpenF1 events of the same last editions. Known grid penalties are entered by
 * the admin and are never touched here.
 */

export type CircuitInsightRefresh = {
  circuitKey: string;
  winners: number;
  safetyCarRatePct: number | null;
  safetyCarEditions: number;
  /** True when OpenF1 failed (not merely "no edition available"). */
  safetyCarFetchFailed?: boolean;
  error?: string;
};

export async function refreshCircuitInsights(
  circuitKey: string,
  options: { skipSafetyCar?: boolean } = {},
): Promise<CircuitInsightRefresh> {
  const db = getDb();

  let winners: CircuitWinnerEdition[];
  try {
    const data = await fetchJolpica(
      `circuits/${encodeURIComponent(circuitKey)}/results/1.json?limit=100`,
      circuitWinnersResponseSchema,
    );
    winners = normalizeCircuitWinners(data.MRData.RaceTable.Races);
  } catch (error) {
    return {
      circuitKey,
      winners: 0,
      safetyCarRatePct: null,
      safetyCarEditions: 0,
      error:
        error instanceof Error ? error.message : "Jolpica winners unavailable.",
    };
  }

  if (winners.length === 0) {
    return {
      circuitKey,
      winners: 0,
      safetyCarRatePct: null,
      safetyCarEditions: 0,
      error: "NO_WINNERS",
    };
  }

  const safetyCarFlags: boolean[] = [];
  let safetyCarFetchFailed = false;
  if (!options.skipSafetyCar) {
    for (const edition of winners) {
      const resolution = await resolveHistoricalSafetyCar({
        year: edition.year,
        startsAtUtc: edition.startsAtUtc,
      });
      if (resolution.status === "RESOLVED") {
        safetyCarFlags.push(resolution.safetyCarDeployed);
      } else if (resolution.reason === "FETCH_FAILED") {
        // The client already retried with backoff: stop hammering the API.
        safetyCarFetchFailed = true;
        break;
      }
    }
  }

  const computedRate = computeSafetyCarRatePct(safetyCarFlags);

  const [existing] = await db
    .select({ safetyCarRatePct: circuitInsights.safetyCarRatePct })
    .from(circuitInsights)
    .where(eq(circuitInsights.circuitKey, circuitKey))
    .limit(1);

  // A failed OpenF1 pass keeps the previous value instead of erasing "n/d".
  const safetyCarRatePct = computedRate ?? existing?.safetyCarRatePct ?? null;
  const last3Winners = winners.map((winner) => ({
    year: winner.year,
    round: winner.round,
    raceName: winner.raceName,
    driverName: winner.driverName,
    teamName: winner.teamName,
  }));
  const now = new Date();

  await db
    .insert(circuitInsights)
    .values({
      circuitKey,
      last3WinnersJson: last3Winners,
      safetyCarRatePct,
      updatedAtUtc: now,
    })
    .onConflictDoUpdate({
      target: circuitInsights.circuitKey,
      set: {
        last3WinnersJson: last3Winners,
        safetyCarRatePct,
        updatedAtUtc: now,
      },
    });

  return {
    circuitKey,
    winners: last3Winners.length,
    safetyCarRatePct,
    safetyCarEditions: safetyCarFlags.length,
    safetyCarFetchFailed,
  };
}

export async function listActiveCircuitKeys(): Promise<string[]> {
  const db = getDb();

  const [active] = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);

  let seasonId = active?.id;
  if (!seasonId) {
    const [latest] = await db
      .select({ id: seasons.id })
      .from(seasons)
      .orderBy(desc(seasons.year))
      .limit(1);
    seasonId = latest?.id;
  }
  if (!seasonId) return [];

  const rows = await db
    .selectDistinct({ circuitKey: grandsPrix.circuitExternalId })
    .from(grandsPrix)
    .where(
      and(
        eq(grandsPrix.seasonId, seasonId),
        isNotNull(grandsPrix.circuitExternalId),
      ),
    );

  return rows
    .map((row) => row.circuitKey)
    .filter((key): key is string => Boolean(key));
}

export type AllCircuitInsightsRefresh = {
  circuits: number;
  refreshed: number;
  failed: number;
  results: CircuitInsightRefresh[];
};

export async function refreshAllCircuitInsights(): Promise<AllCircuitInsightsRefresh> {
  const keys = await listActiveCircuitKeys();
  const results: CircuitInsightRefresh[] = [];
  // If OpenF1 refuses the first circuit, do not spend 3 retries on every other
  // circuit: winners are still refreshed and the previous SC rates are kept.
  let openF1Down = false;

  for (const circuitKey of keys) {
    const result = await refreshCircuitInsights(circuitKey, {
      skipSafetyCar: openF1Down,
    });
    results.push(result);
    if (result.safetyCarFetchFailed) {
      openF1Down = true;
    }
  }

  return {
    circuits: keys.length,
    refreshed: results.filter((result) => !result.error).length,
    failed: results.filter((result) => result.error).length,
    results,
  };
}
