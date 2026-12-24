import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";

import { getDb } from "../db";
import {
  grandsPrix,
  seasons,
  sessionDataBlocks,
  sessions,
} from "../db/schema";
import type { SessionType } from "../domain";
import { openF1HistoryEnabled } from "../flags";
import { fetchSessionLaps, fetchSessionPitStops } from "../race-intelligence/jolpica-blocks";
import {
  fetchOvertakes,
  fetchPit,
  fetchRaceControl,
  fetchStartingGrid,
  fetchStints,
  fetchWeather,
  resolveSessionKey,
} from "../race-intelligence/openf1-blocks";
import { upsertBlock } from "../race-intelligence/service";

/** V3 — fills `session_data_blocks` for finished races/sprints. */

export type SessionEnrichmentJobResult = {
  candidates: number;
  processed: number;
  skipped: number;
  failed: number;
  blocks: number;
};

const MAX_SESSIONS_PER_RUN = 3;
const PROVISIONAL_TTL_MS = 15 * 60 * 1000;
const CORE_BLOCKS = ["LAPS", "STINTS", "PIT"] as const;

type Candidate = {
  id: string;
  type: SessionType;
  status: "PROVISIONAL" | "FINAL" | "LOCKED" | "LIVE" | "OPEN";
  startsAtUtc: Date;
  openf1SessionKey: number | null;
  seasonYear: number;
  round: number;
};

async function loadCandidates(filter: {
  seasonYear?: number;
  round?: number;
} = {}): Promise<Candidate[]> {
  const db = getDb();
  const conditions = [
    inArray(sessions.status, ["PROVISIONAL", "FINAL"]),
    inArray(sessions.type, ["RACE", "SPRINT"]),
    isNotNull(sessions.resultsFetchedAt),
  ];
  if (filter.seasonYear !== undefined) {
    conditions.push(eq(seasons.year, filter.seasonYear));
  }
  if (filter.round !== undefined) {
    conditions.push(eq(grandsPrix.round, filter.round));
  }

  return db
    .select({
      id: sessions.id,
      type: sessions.type,
      status: sessions.status,
      startsAtUtc: sessions.startsAtUtc,
      openf1SessionKey: sessions.openf1SessionKey,
      seasonYear: seasons.year,
      round: grandsPrix.round,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .innerJoin(seasons, eq(grandsPrix.seasonId, seasons.id))
    .where(and(...conditions))
    .orderBy(sql`${sessions.resultsFetchedAt} asc nulls first`)
    .limit(12);
}

async function loadExistingBlocks(
  sessionId: string,
): Promise<Map<string, Date>> {
  const db = getDb();
  const rows = await db
    .select({
      block: sessionDataBlocks.block,
      updatedAtUtc: sessionDataBlocks.updatedAtUtc,
    })
    .from(sessionDataBlocks)
    .where(eq(sessionDataBlocks.sessionId, sessionId));
  return new Map(rows.map((row) => [row.block, row.updatedAtUtc]));
}

function isFreshEnough(
  candidate: Candidate,
  blocks: Map<string, Date>,
  now: Date,
): boolean {
  if (candidate.status === "FINAL") {
    return CORE_BLOCKS.every((block) => blocks.has(block));
  }
  const latest = [...blocks.values()].sort(
    (a, b) => b.getTime() - a.getTime(),
  )[0];
  return latest !== undefined && now.getTime() - latest.getTime() < PROVISIONAL_TTL_MS;
}

async function enrichOne(
  candidate: Candidate,
  force: boolean,
): Promise<{ processed: boolean; blocks: number; failed: boolean }> {
  const existing = await loadExistingBlocks(candidate.id);
  if (!force && isFreshEnough(candidate, existing, new Date())) {
    return { processed: false, blocks: 0, failed: false };
  }

  let blocks = 0;
  let failed = false;
  const write = async (
    block: Parameters<typeof upsertBlock>[0]["block"],
    payload: unknown,
    source: "JOLPICA" | "OPENF1",
  ) => {
    if (!force && existing.has(block)) return;
    await upsertBlock({
      sessionId: candidate.id,
      block,
      payload,
      source,
      status: "OK",
    });
    blocks += 1;
  };

  try {
    const laps = await fetchSessionLaps(candidate.seasonYear, candidate.round);
    if (laps.length > 0) await write("LAPS", laps, "JOLPICA");

    const pitStops = await fetchSessionPitStops(
      candidate.seasonYear,
      candidate.round,
    );
    if (pitStops.length > 0) await write("PIT", pitStops, "JOLPICA");
  } catch (error) {
    failed = true;
    console.warn(
      `[race-intel] Jolpica blocks failed for ${candidate.id}:`,
      error instanceof Error ? error.message : "unknown error",
    );
  }

  if (!openF1HistoryEnabled()) {
    return { processed: true, blocks, failed };
  }

  let sessionKey = candidate.openf1SessionKey;
  if (sessionKey === null) {
    try {
      sessionKey = await resolveSessionKey({
        year: candidate.seasonYear,
        startsAtUtc: candidate.startsAtUtc,
      });
    } catch (error) {
      console.warn(
        `[race-intel] OpenF1 session lookup failed for ${candidate.id}:`,
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }

  if (sessionKey === null) return { processed: true, blocks, failed };

  const openf1Blocks: {
    block: "WEATHER" | "STINTS" | "PIT" | "GRID" | "RACE_CONTROL" | "OVERTAKES";
    load: () => Promise<unknown>;
    hasData: (value: unknown) => boolean;
  }[] = [
    {
      block: "WEATHER",
      load: () => fetchWeather(sessionKey),
      hasData: (value) => Array.isArray(value) && value.length > 0,
    },
    {
      block: "STINTS",
      load: () => fetchStints(sessionKey),
      hasData: (value) => Array.isArray(value) && value.length > 0,
    },
    {
      block: "PIT",
      load: () => fetchPit(sessionKey),
      hasData: (value) => Array.isArray(value) && value.length > 0,
    },
    {
      block: "GRID",
      load: () => fetchStartingGrid(sessionKey),
      hasData: (value) => Array.isArray(value) && value.length > 0,
    },
    {
      block: "RACE_CONTROL",
      load: () => fetchRaceControl(sessionKey),
      hasData: (value) => Array.isArray(value) && value.length > 0,
    },
    {
      block: "OVERTAKES",
      load: () => fetchOvertakes(sessionKey),
      hasData: (value) => Array.isArray(value) && value.length > 0,
    },
  ];

  for (const entry of openf1Blocks) {
    if (!force && existing.has(entry.block)) continue;
    try {
      const payload = await entry.load();
      if (!entry.hasData(payload)) continue;
      await write(entry.block, payload, "OPENF1");
    } catch (error) {
      // A missing endpoint (404) or a transient OpenF1 failure must not block
      // the other blocks, the page or the official scoring.
      console.warn(
        `[race-intel] ${entry.block} unavailable for ${candidate.id}:`,
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }

  return { processed: true, blocks, failed };
}

export async function runSessionEnrichmentJob(
  options: {
    force?: boolean;
    seasonYear?: number;
    round?: number;
    limit?: number;
  } = {},
): Promise<SessionEnrichmentJobResult> {
  const candidates = await loadCandidates(options);
  const maxSessions = options.limit ?? MAX_SESSIONS_PER_RUN;
  const summary: SessionEnrichmentJobResult = {
    candidates: candidates.length,
    processed: 0,
    skipped: 0,
    failed: 0,
    blocks: 0,
  };

  for (const candidate of candidates) {
    if (summary.processed >= maxSessions) break;
    const result = await enrichOne(candidate, options.force ?? false);
    if (!result.processed) {
      summary.skipped += 1;
      continue;
    }
    summary.processed += 1;
    summary.blocks += result.blocks;
    if (result.failed) summary.failed += 1;
  }

  if (summary.processed > 0) {
    console.info(
      `[race-intel] enrichment: ${summary.processed} session(s), ${summary.blocks} block(s), ${summary.failed} failure(s).`,
    );
  }
  return summary;
}
