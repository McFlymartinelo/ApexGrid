import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { ZodType } from "zod";

import { getDb } from "../db";
import {
  circuitInsights,
  drivers,
  grandsPrix,
  sessionDataBlocks,
  sessionResults,
  sessions,
  type SessionDataBlock,
} from "../db/schema";
import { parseStoredResultPayload } from "../results/types";
import { buildSessionAnalysis } from "./aggregate";
import {
  circuitBriefingPayloadSchema,
  gridRowsPayloadSchema,
  lapRowsPayloadSchema,
  overtakeRowsPayloadSchema,
  pitRowsPayloadSchema,
  raceControlRowsPayloadSchema,
  stintRowsPayloadSchema,
  weatherSamplesPayloadSchema,
} from "./schemas";
import type {
  CircuitBriefingView,
  ClassificationRow,
  DriverMeta,
  DriverNumberMap,
  EnrichmentBlockSource,
  EnrichmentBlockStatus,
  GridRow,
  LapRow,
  OvertakeRow,
  PitRow,
  RaceControlRow,
  SessionAnalysisView,
  StintRow,
  WeatherSample,
} from "./types";

/** V3 — database-facing Race Intelligence service (read side + upserts). */

export async function upsertBlock(input: {
  sessionId: string;
  block: SessionDataBlock;
  payload: unknown;
  source: EnrichmentBlockSource;
  status?: EnrichmentBlockStatus;
}): Promise<void> {
  const db = getDb();
  const now = new Date();
  await db
    .insert(sessionDataBlocks)
    .values({
      sessionId: input.sessionId,
      block: input.block,
      payloadJson: input.payload,
      source: input.source,
      status: input.status ?? "OK",
      fetchedAtUtc: now,
      updatedAtUtc: now,
    })
    .onConflictDoUpdate({
      target: [sessionDataBlocks.sessionId, sessionDataBlocks.block],
      set: {
        payloadJson: input.payload,
        source: input.source,
        status: input.status ?? "OK",
        fetchedAtUtc: now,
        updatedAtUtc: now,
      },
    });
}

type DriverMaps = {
  byNumber: DriverNumberMap;
  byExternal: ReadonlyMap<string, DriverMeta>;
  numberByExternal: ReadonlyMap<string, number>;
};

async function loadDriverMaps(sessionId: string): Promise<DriverMaps> {
  const db = getDb();
  const [session] = await db
    .select({ seasonId: grandsPrix.seasonId })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!session) {
    return {
      byNumber: new Map(),
      byExternal: new Map(),
      numberByExternal: new Map(),
    };
  }

  const rows = await db
    .select({
      externalId: drivers.externalId,
      code: drivers.code,
      teamName: drivers.teamName,
      teamColorHex: drivers.teamColorHex,
      number: drivers.number,
    })
    .from(drivers)
    .where(
      and(
        eq(drivers.seasonId, session.seasonId),
        isNotNull(drivers.number),
      ),
    );

  const byNumber = new Map<number, DriverMeta>();
  const byExternal = new Map<string, DriverMeta>();
  const numberByExternal = new Map<string, number>();
  for (const row of rows) {
    const meta: DriverMeta = {
      externalId: row.externalId,
      code: row.code,
      teamName: row.teamName,
      teamColorHex: row.teamColorHex,
    };
    byExternal.set(row.externalId, meta);
    if (row.number !== null) {
      byNumber.set(row.number, meta);
      numberByExternal.set(row.externalId, row.number);
    }
  }
  return { byNumber, byExternal, numberByExternal };
}

function parseBlock<T>(payload: unknown, schema: ZodType<T>): T | null {
  const parsed = schema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

/**
 * OpenF1's `/starting_grid` is not available for every session. When it is
 * missing, the qualifying classification is a good fallback (penalties aside).
 */
async function loadQualifyingGrid(
  sessionId: string,
  numberByExternal: ReadonlyMap<string, number>,
): Promise<GridRow[]> {
  const db = getDb();
  const [session] = await db
    .select({ grandPrixId: sessions.grandPrixId, type: sessions.type })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!session || session.type !== "RACE") return [];

  const [qualifying] = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(
        eq(sessions.grandPrixId, session.grandPrixId),
        eq(sessions.type, "QUALIFYING"),
      ),
    )
    .limit(1);
  if (!qualifying) return [];

  const [resultRow] = await db
    .select({ payload: sessionResults.payloadJson })
    .from(sessionResults)
    .where(eq(sessionResults.sessionId, qualifying.id))
    .orderBy(desc(sessionResults.fetchedAt))
    .limit(1);

  const payload = parseStoredResultPayload(resultRow?.payload);
  if (!payload) return [];

  return payload.rows.flatMap((row) => {
    const number = numberByExternal.get(row.driverExternalId);
    if (number === undefined || row.position === null) return [];
    return [
      {
        driverNumber: number,
        position: row.position,
        lapDurationSec: null,
      },
    ];
  });
}

/**
 * Never throws: a malformed block or a missing OpenF1 feed must not break the
 * GP page. Returns null when no usable block exists.
 */
export async function getSessionAnalysis(
  sessionId: string,
): Promise<SessionAnalysisView | null> {
  try {
    const db = getDb();
    const blocks = await db
      .select({
        block: sessionDataBlocks.block,
        payloadJson: sessionDataBlocks.payloadJson,
      })
      .from(sessionDataBlocks)
      .where(eq(sessionDataBlocks.sessionId, sessionId));

    if (blocks.length === 0) return null;

    const byBlock = new Map(blocks.map((row) => [row.block, row.payloadJson]));

    const weather =
      parseBlock<WeatherSample[]>(
        byBlock.get("WEATHER"),
        weatherSamplesPayloadSchema,
      ) ?? [];
    const stints =
      parseBlock<StintRow[]>(byBlock.get("STINTS"), stintRowsPayloadSchema) ??
      [];
    const pit =
      parseBlock<PitRow[]>(byBlock.get("PIT"), pitRowsPayloadSchema) ?? [];
    const laps =
      parseBlock<LapRow[]>(byBlock.get("LAPS"), lapRowsPayloadSchema) ?? [];
    let grid =
      parseBlock<GridRow[]>(byBlock.get("GRID"), gridRowsPayloadSchema) ?? [];
    const raceControl =
      parseBlock<RaceControlRow[]>(
        byBlock.get("RACE_CONTROL"),
        raceControlRowsPayloadSchema,
      ) ?? [];
    const overtakes =
      parseBlock<OvertakeRow[]>(
        byBlock.get("OVERTAKES"),
        overtakeRowsPayloadSchema,
      ) ?? [];

    const [resultRow] = await db
      .select({ payload: sessionResults.payloadJson })
      .from(sessionResults)
      .where(eq(sessionResults.sessionId, sessionId))
      .orderBy(desc(sessionResults.fetchedAt))
      .limit(1);

    const classification: ClassificationRow[] =
      parseStoredResultPayload(resultRow?.payload)?.rows.map((row) => ({
        driverExternalId: row.driverExternalId,
        position: row.position ?? null,
      })) ?? [];

    const drivers = await loadDriverMaps(sessionId);

    if (grid.length === 0) {
      grid = await loadQualifyingGrid(sessionId, drivers.numberByExternal);
    }

    const analysis = buildSessionAnalysis({
      weather,
      stints,
      pit,
      laps,
      grid,
      classification,
      raceControl,
      overtakes,
      driversByNumber: drivers.byNumber,
      driversByExternal: drivers.byExternal,
    });

    const hasUsefulData =
      analysis.weather !== null ||
      analysis.fastestLap !== null ||
      analysis.stints.length > 0 ||
      analysis.pit !== null ||
      analysis.gridDelta.length > 0 ||
      analysis.raceControl !== null;

    return hasUsefulData ? analysis : null;
  } catch (error) {
    console.error(
      "[race-intel] session analysis unavailable:",
      error instanceof Error ? error.message : "unknown error",
    );
    return null;
  }
}

export async function getCircuitBriefing(
  circuitKey: string | null | undefined,
): Promise<CircuitBriefingView | null> {
  if (!circuitKey) return null;
  try {
    const db = getDb();
    const [row] = await db
      .select({ briefingJson: circuitInsights.briefingJson })
      .from(circuitInsights)
      .where(eq(circuitInsights.circuitKey, circuitKey))
      .limit(1);

    const parsed = circuitBriefingPayloadSchema.safeParse(row?.briefingJson);
    return parsed.success ? parsed.data : null;
  } catch (error) {
    console.error(
      "[race-intel] circuit briefing unavailable:",
      error instanceof Error ? error.message : "unknown error",
    );
    return null;
  }
}

export async function saveCircuitBriefing(
  circuitKey: string,
  briefing: CircuitBriefingView,
): Promise<void> {
  const db = getDb();
  await db
    .insert(circuitInsights)
    .values({
      circuitKey,
      briefingJson: briefing,
      updatedAtUtc: new Date(),
    })
    .onConflictDoUpdate({
      target: circuitInsights.circuitKey,
      set: {
        briefingJson: briefing,
        updatedAtUtc: new Date(),
      },
    });
}
