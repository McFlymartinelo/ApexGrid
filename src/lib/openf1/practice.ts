import { z } from "zod";

import type { ExtraSessionType } from "../domain";
import {
  isPracticeTyreCompound,
  type PracticeCompoundUsage,
  type PracticeSessionResultJson,
  type PracticeTyreCompound,
} from "../practice-types";
import { getOpenF1Client, type OpenF1Client } from "./client";
import {
  loadOpenF1Sessions,
  type OpenF1RaceSession,
} from "./history";

/**
 * Historical practice/shootout results. OpenF1 does not expose a single
 * "classification" endpoint, so we combine three free historical endpoints:
 * `session_result` (position, best lap, laps), `stints` (tyres) and `drivers`
 * (names/teams). The result is normalised and cached in our database.
 */

const segmentNumberSchema = z.union([
  z.number(),
  z.array(z.number().nullish()),
  z.null(),
]);

const sessionResultSchema = z.array(
  z.object({
    position: z.number().int().nullish(),
    driver_number: z.number().int().nullish(),
    number_of_laps: z.number().int().nullish(),
    dnf: z.boolean().nullish(),
    dns: z.boolean().nullish(),
    dsq: z.boolean().nullish(),
    /**
     * Practice 1–3 return a scalar best lap. Sprint Qualifying returns one
     * value per segment (SQ1/SQ2/SQ3), with trailing nulls when eliminated.
     */
    duration: segmentNumberSchema.optional(),
    gap_to_leader: z
      .union([
        z.number(),
        z.string(),
        z.array(z.union([z.number(), z.string(), z.null()])),
        z.null(),
      ])
      .optional(),
  }),
);

const stintsSchema = z.array(
  z.object({
    driver_number: z.number().int().nullish(),
    stint_number: z.number().int().nullish(),
    lap_start: z.number().int().nullish(),
    lap_end: z.number().int().nullish(),
    compound: z.string().nullish(),
  }),
);

const driversSchema = z.array(
  z.object({
    driver_number: z.number().int().nullish(),
    name_acronym: z.string().nullish(),
    full_name: z.string().nullish(),
    team_name: z.string().nullish(),
    team_colour: z.string().nullish(),
  }),
);

/** OpenF1 session names per extra session type (case-insensitive match). */
const PRACTICE_SESSION_NAMES: Record<ExtraSessionType, readonly string[]> = {
  FP1: ["practice 1"],
  FP2: ["practice 2"],
  FP3: ["practice 3"],
  SPRINT_QUALIFYING: ["sprint qualifying", "sprint shootout"],
};

const DEFAULT_MATCH_TOLERANCE_MS = 12 * 60 * 60 * 1000;

function normalizeName(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Picks the OpenF1 session matching a practice type and its Jolpica start
 * time. Matching by time keeps the resolution stable if OpenF1 renames a
 * session.
 */
export function pickPracticeSession(
  sessions: readonly OpenF1RaceSession[],
  type: ExtraSessionType,
  startsAtUtc: Date,
  toleranceMs = DEFAULT_MATCH_TOLERANCE_MS,
): OpenF1RaceSession | null {
  const target = startsAtUtc.getTime();
  if (Number.isNaN(target)) return null;
  const names = PRACTICE_SESSION_NAMES[type];

  let best: { session: OpenF1RaceSession; diff: number } | null = null;
  for (const session of sessions) {
    if (!names.includes(normalizeName(session.session_name))) continue;
    const start = Date.parse(session.date_start);
    if (Number.isNaN(start)) continue;
    const diff = Math.abs(start - target);
    if (diff > toleranceMs) continue;
    if (!best || diff < best.diff) best = { session, diff };
  }

  return best?.session ?? null;
}

function parseGap(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value.replace("+", ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (Array.isArray(value)) {
    // Segment array: the last completed segment carries the final gap.
    for (let index = value.length - 1; index >= 0; index -= 1) {
      const parsed = parseGap(value[index]);
      if (parsed !== null) return parsed;
    }
    return null;
  }
  return null;
}

/**
 * Best lap of a session result. Practices store a scalar; the sprint
 * shootout stores one lap per segment, so we keep the fastest.
 */
function parseBestLap(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (Array.isArray(value)) {
    const laps = value.filter(
      (entry): entry is number =>
        typeof entry === "number" && Number.isFinite(entry) && entry > 0,
    );
    return laps.length > 0 ? Math.min(...laps) : null;
  }
  return null;
}

function hexColor(value: string | null | undefined): string {
  const raw = (value ?? "").trim().replace(/^#/, "");
  return /^[0-9A-Fa-f]{6}$/.test(raw) ? `#${raw.toUpperCase()}` : "#9ca3af";
}

const COMPOUND_ORDER: PracticeTyreCompound[] = [
  "SOFT",
  "MEDIUM",
  "HARD",
  "INTERMEDIATE",
  "WET",
];

/** Aggregates each driver's stints into a "tyres used" list. */
export function buildCompoundUsage(
  stints: readonly {
    driver_number?: number | null;
    lap_start?: number | null;
    lap_end?: number | null;
    compound?: string | null;
  }[],
): Map<number, PracticeCompoundUsage[]> {
  const byDriver = new Map<number, Map<PracticeTyreCompound, number>>();

  for (const stint of stints) {
    if (stint.driver_number == null) continue;
    const compound = (stint.compound ?? "").trim().toUpperCase();
    if (!isPracticeTyreCompound(compound)) continue;
    const laps =
      stint.lap_start != null && stint.lap_end != null
        ? Math.max(0, stint.lap_end - stint.lap_start + 1)
        : 0;

    const usage = byDriver.get(stint.driver_number) ?? new Map();
    usage.set(compound, (usage.get(compound) ?? 0) + laps);
    byDriver.set(stint.driver_number, usage);
  }

  const result = new Map<number, PracticeCompoundUsage[]>();
  for (const [driverNumber, usage] of byDriver) {
    result.set(
      driverNumber,
      [...usage.entries()]
        .filter(([, laps]) => laps > 0)
        .map(([compound, laps]) => ({ compound, laps }))
        .sort(
          (a, b) =>
            b.laps - a.laps ||
            COMPOUND_ORDER.indexOf(a.compound) -
              COMPOUND_ORDER.indexOf(b.compound),
        ),
    );
  }
  return result;
}

export function buildPracticeResult(input: {
  sessionKey: number;
  sessionResult: z.infer<typeof sessionResultSchema>;
  stints: z.infer<typeof stintsSchema>;
  drivers: z.infer<typeof driversSchema>;
  fetchedAt?: Date;
}): PracticeSessionResultJson {
  const driversByNumber = new Map<
    number,
    z.infer<typeof driversSchema>[number]
  >();
  for (const driver of input.drivers) {
    if (driver.driver_number != null) {
      driversByNumber.set(driver.driver_number, driver);
    }
  }

  const compoundsByDriver = buildCompoundUsage(input.stints);

  const rows = input.sessionResult
    .flatMap((entry) => {
      if (entry.driver_number == null) return [];
      const driver = driversByNumber.get(entry.driver_number);
      const bestLap = parseBestLap(entry.duration);

      return [
        {
          position: entry.position ?? null,
          driverNumber: entry.driver_number,
          code:
            driver?.name_acronym?.trim().toUpperCase() ||
            `#${entry.driver_number}`,
          fullName: driver?.full_name?.trim() || "Pilote",
          teamName: driver?.team_name?.trim() || "—",
          teamColorHex: hexColor(driver?.team_colour),
          bestLapSeconds: bestLap,
          gapSeconds: parseGap(entry.gap_to_leader),
          laps: entry.number_of_laps ?? null,
          compounds: compoundsByDriver.get(entry.driver_number) ?? [],
        },
      ];
    })
    .sort(
      (a, b) =>
        (a.position ?? Number.MAX_SAFE_INTEGER) -
        (b.position ?? Number.MAX_SAFE_INTEGER),
    );

  return {
    sessionKey: input.sessionKey,
    fetchedAtUtc: (input.fetchedAt ?? new Date()).toISOString(),
    rows,
  };
}

/** Fetches and normalises one practice session. Never throws on empty data. */
export async function fetchPracticeResult(
  sessionKey: number,
  client: OpenF1Client = getOpenF1Client(),
): Promise<PracticeSessionResultJson> {
  const sessionResult = await client.fetchJson(
    `/session_result?session_key=${sessionKey}`,
    sessionResultSchema,
  );
  const stints = await client.fetchJson(
    `/stints?session_key=${sessionKey}`,
    stintsSchema,
  );
  const drivers = await client.fetchJson(
    `/drivers?session_key=${sessionKey}`,
    driversSchema,
  );

  return buildPracticeResult({
    sessionKey,
    sessionResult,
    stints,
    drivers,
  });
}

export type PracticeResolution =
  | { status: "RESOLVED"; sessionKey: number; result: PracticeSessionResultJson }
  | {
      status: "UNAVAILABLE";
      reason: "NO_SESSION" | "EMPTY" | "FETCH_FAILED";
      message?: string;
    };

/** Resolves one extra session (EL1…) and returns its classification. */
export async function resolvePracticeResult(
  input: {
    year: number;
    type: ExtraSessionType;
    startsAtUtc: Date;
    sessions?: readonly OpenF1RaceSession[];
  },
  client: OpenF1Client = getOpenF1Client(),
): Promise<PracticeResolution> {
  try {
    const sessions =
      input.sessions ?? (await loadOpenF1Sessions(input.year, client));
    const session = pickPracticeSession(
      sessions,
      input.type,
      input.startsAtUtc,
    );
    if (!session) {
      return { status: "UNAVAILABLE", reason: "NO_SESSION" };
    }

    const result = await fetchPracticeResult(session.session_key, client);
    if (result.rows.length === 0) {
      return { status: "UNAVAILABLE", reason: "EMPTY" };
    }

    return {
      status: "RESOLVED",
      sessionKey: session.session_key,
      result,
    };
  } catch (error) {
    return {
      status: "UNAVAILABLE",
      reason: "FETCH_FAILED",
      message: error instanceof Error ? error.message : "OpenF1 unavailable.",
    };
  }
}
