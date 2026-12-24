import { createHash } from "node:crypto";

import { z } from "zod";

import type { NormalizedResultRow } from "../classification";
import {
  SESSION_TYPES,
  isQualifyingSession,
  type SessionType,
} from "../domain";
import type { NormalizedFeedResult } from "../jolpica/normalize";

/** V2 Lot A §2.1 — race events resolved after the session (never live). */
export type StoredResultEvents = {
  /** `null` while the Safety-Car question is still pending. */
  safetyCarDeployed: boolean | null;
  source: "OPENF1" | "MANUAL";
};

export type StoredResultPayload = {
  sessionType: SessionType;
  rows: NormalizedResultRow[];
  poleDriverExternalId: string | null;
  fastestLapDataAvailable: boolean;
  /**
   * V2 Lot A — optional so V1/V1.5 rows keep parsing unchanged. Present on
   * RACE payloads once the Safety-Car question has been resolved.
   */
  events?: StoredResultEvents | null;
};

/** Sprint qualifying comes from OpenF1: Jolpica does not publish it. */
export type ResultSource = "JOLPICA" | "OPENF1" | "MANUAL";

export type StoredResult = {
  id: string;
  sessionId: string;
  payload: StoredResultPayload;
  resultsHash: string;
  source: ResultSource;
  fetchedAt: Date;
};

const rowSchema = z.object({
  driverExternalId: z.string().min(1),
  position: z.number().int().nullable(),
  status: z.string(),
  fastestLapRank: z.number().int().nullable(),
  /** V1.5 — absent in V1 rows, hence the default. */
  lapsCompleted: z.number().int().nonnegative().nullable().default(null),
});

const eventsSchema = z.object({
  safetyCarDeployed: z.boolean().nullable(),
  source: z.enum(["OPENF1", "MANUAL"]),
});

const payloadSchema = z.object({
  sessionType: z.enum(SESSION_TYPES),
  rows: z.array(rowSchema),
  poleDriverExternalId: z.string().nullable().default(null),
  fastestLapDataAvailable: z.boolean().default(false),
  /** V2 Lot A — absent in V1/V1.5 rows. */
  events: eventsSchema.nullable().default(null),
});

export function parseStoredResultPayload(
  value: unknown,
): StoredResultPayload | null {
  const parsed = payloadSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function hashResultPayload(payload: StoredResultPayload): string {
  const rows = [...payload.rows].sort(
    (a, b) =>
      (a.position ?? Number.MAX_SAFE_INTEGER) -
        (b.position ?? Number.MAX_SAFE_INTEGER) ||
      a.driverExternalId.localeCompare(b.driverExternalId),
  );

  const canonical: Record<string, unknown> = {
    sessionType: payload.sessionType,
    rows: rows.map((row) => ({
      d: row.driverExternalId,
      p: row.position,
      s: row.status,
      f: row.fastestLapRank,
    })),
    pole: payload.poleDriverExternalId,
    fl: payload.fastestLapDataAvailable,
  };

  // V2 Lot A: only hash `events` when it is resolved. Rows stored before V2
  // (no `events` key) keep the exact same hash, so deploying V2 never
  // triggers a spurious full re-score; resolving the Safety Car later does.
  if (payload.events) {
    canonical.events = {
      sc: payload.events.safetyCarDeployed,
      src: payload.events.source,
    };
  }

  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export function buildFeedResultPayload(
  sessionType: SessionType,
  feed: NormalizedFeedResult,
  poleDriverExternalId: string | null,
): StoredResultPayload {
  const pole =
    isQualifyingSession(sessionType)
      ? feed.poleDriverExternalId
      : (poleDriverExternalId ?? feed.poleDriverExternalId);

  return {
    sessionType,
    rows: feed.rows,
    poleDriverExternalId: pole,
    fastestLapDataAvailable:
      sessionType === "RACE" ? feed.fastestLapDataAvailable : false,
    /** V2 Lot A — resolved later by the historical OpenF1 pass or the admin. */
    events: null,
  };
}

export type ManualResultInput = {
  sessionType: SessionType;
  p1: string;
  p2: string;
  p3: string;
  pole: string | null;
  fastestLap: string | null;
  dnf: string[];
};

/** Normalised manual result: enough rows for podium, DNF and fastest lap. */
export function buildManualResultPayload(input: ManualResultInput): {
  payload: StoredResultPayload;
  hash: string;
} {
  if (new Set([input.p1, input.p2, input.p3]).size !== 3) {
    throw new Error("Podium drivers must be distinct.");
  }

  const dnf = [...new Set(input.dnf)];
  if (dnf.some((id) => [input.p1, input.p2, input.p3].includes(id))) {
    throw new Error("A podium driver cannot be classified as DNF.");
  }

  const rows: NormalizedResultRow[] = [
    {
      driverExternalId: input.p1,
      position: 1,
      status: "Finished",
      fastestLapRank:
        input.sessionType === "RACE" && input.fastestLap === input.p1
          ? 1
          : null,
    },
    {
      driverExternalId: input.p2,
      position: 2,
      status: "Finished",
      fastestLapRank:
        input.sessionType === "RACE" && input.fastestLap === input.p2
          ? 1
          : null,
    },
    {
      driverExternalId: input.p3,
      position: 3,
      status: "Finished",
      fastestLapRank:
        input.sessionType === "RACE" && input.fastestLap === input.p3
          ? 1
          : null,
    },
  ];

  for (const driverId of dnf) {
    rows.push({
      driverExternalId: driverId,
      position: null,
      status: "Retired",
      fastestLapRank: null,
    });
  }

  let fastestLapDataAvailable = false;

  if (input.sessionType === "RACE" && input.fastestLap) {
    if (dnf.includes(input.fastestLap)) {
      throw new Error("The fastest-lap driver must be a finisher.");
    }
    fastestLapDataAvailable = true;
    const existing = rows.find(
      (row) => row.driverExternalId === input.fastestLap,
    );
    if (existing) {
      existing.fastestLapRank = 1;
    } else {
      rows.push({
        driverExternalId: input.fastestLap,
        position: null,
        status: "Finished",
        fastestLapRank: 1,
      });
    }
  }

  const payload: StoredResultPayload = {
    sessionType: input.sessionType,
    rows,
    poleDriverExternalId:
      isQualifyingSession(input.sessionType) ? input.p1 : input.pole,
    fastestLapDataAvailable,
    events: null,
  };

  return { payload, hash: hashResultPayload(payload) };
}
