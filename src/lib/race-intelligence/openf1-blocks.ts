import { fetchOpenF1 } from "../openf1/client";
import {
  openF1IntervalsSchema,
  openF1LocationSchema,
  openF1OvertakesSchema,
  openF1PitSchema,
  openF1RaceControlSchema,
  openF1SessionsSchema,
  openF1StartingGridSchema,
  openF1StintsSchema,
  openF1WeatherSchema,
} from "./schemas";
import { normalizeCompound } from "./aggregate";
import type {
  GridRow,
  IntervalRow,
  LocationRow,
  OvertakeRow,
  PitRow,
  RaceControlRow,
  StintRow,
  WeatherSample,
} from "./types";

/** V3 — OpenF1 historical blocks (server/worker only, free tier). */

export type OpenF1Fetcher = <T>(
  path: string,
  schema: import("zod").ZodType<T>,
) => Promise<T>;

const SESSION_CACHE_TTL_MS = 30 * 60 * 1000;
const DEFAULT_MATCH_TOLERANCE_MS = 12 * 60 * 60 * 1000;

type CachedSession = {
  sessionKey: number;
  sessionName: string;
  sessionType: string | null;
  dateStart: string;
};

const sessionCache = new Map<
  number,
  { expiresAt: number; sessions: CachedSession[] }
>();

async function loadSessions(
  year: number,
  fetcher: OpenF1Fetcher,
): Promise<CachedSession[]> {
  const cached = sessionCache.get(year);
  if (cached && cached.expiresAt > Date.now()) return cached.sessions;

  const rows = await fetcher(`sessions?year=${year}`, openF1SessionsSchema);
  const sessions: CachedSession[] = rows.map((row) => ({
    sessionKey: row.session_key,
    sessionName: row.session_name,
    sessionType: row.session_type ?? null,
    dateStart: row.date_start,
  }));
  sessionCache.set(year, {
    expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
    sessions,
  });
  return sessions;
}

function isRaceSession(session: CachedSession): boolean {
  return (
    session.sessionName.trim().toLowerCase() === "race" ||
    (session.sessionType ?? "").trim().toLowerCase() === "race"
  );
}

export function pickClosestSession(
  sessions: readonly CachedSession[],
  startsAtUtc: Date,
  toleranceMs = DEFAULT_MATCH_TOLERANCE_MS,
): CachedSession | null {
  const target = startsAtUtc.getTime();
  if (Number.isNaN(target)) return null;

  let best: { session: CachedSession; diff: number } | null = null;
  for (const session of sessions) {
    if (!isRaceSession(session)) continue;
    const start = Date.parse(session.dateStart);
    if (Number.isNaN(start)) continue;
    const diff = Math.abs(start - target);
    if (diff > toleranceMs) continue;
    if (!best || diff < best.diff) best = { session, diff };
  }
  return best?.session ?? null;
}

export async function resolveSessionKey(input: {
  year: number;
  startsAtUtc: Date;
  knownKey?: number | null;
  fetcher?: OpenF1Fetcher;
}): Promise<number | null> {
  if (input.knownKey) return input.knownKey;
  const fetcher = input.fetcher ?? fetchOpenF1;
  const sessions = await loadSessions(input.year, fetcher);
  return pickClosestSession(sessions, input.startsAtUtc)?.sessionKey ?? null;
}

export async function fetchWeather(
  sessionKey: number,
  fetcher: OpenF1Fetcher = fetchOpenF1,
): Promise<WeatherSample[]> {
  const rows = await fetcher(
    `weather?session_key=${sessionKey}`,
    openF1WeatherSchema,
  );
  return rows.map((row) => ({
    date: row.date ?? null,
    airTempC: row.air_temperature ?? null,
    trackTempC: row.track_temperature ?? null,
    humidityPct: row.humidity ?? null,
    rainfall: row.rainfall ?? null,
    windKph:
      row.wind_speed !== null && row.wind_speed !== undefined
        ? row.wind_speed * 3.6
        : null,
  }));
}

export async function fetchStints(
  sessionKey: number,
  fetcher: OpenF1Fetcher = fetchOpenF1,
): Promise<StintRow[]> {
  const rows = await fetcher(
    `stints?session_key=${sessionKey}`,
    openF1StintsSchema,
  );
  return rows.flatMap((row) => {
    const compound = normalizeCompound(row.compound);
    if (!compound) return [];
    if (row.lap_end < row.lap_start) return [];
    return [
      {
        driverNumber: row.driver_number,
        stintNumber: row.stint_number,
        lapStart: row.lap_start,
        lapEnd: row.lap_end,
        compound,
        tyreAgeAtStart: row.tyre_age_at_start ?? null,
      },
    ];
  });
}

export async function fetchPit(
  sessionKey: number,
  fetcher: OpenF1Fetcher = fetchOpenF1,
): Promise<PitRow[]> {
  const rows = await fetcher(`pit?session_key=${sessionKey}`, openF1PitSchema);
  return rows.map((row) => ({
    driverNumber: row.driver_number,
    lap: row.lap_number,
    laneDurationSec: row.lane_duration ?? null,
    stopDurationSec: row.stop_duration ?? null,
  }));
}

export async function fetchStartingGrid(
  sessionKey: number,
  fetcher: OpenF1Fetcher = fetchOpenF1,
): Promise<GridRow[]> {
  const rows = await fetcher(
    `starting_grid?session_key=${sessionKey}`,
    openF1StartingGridSchema,
  );
  return rows.map((row) => ({
    driverNumber: row.driver_number,
    position: row.position,
    lapDurationSec: row.lap_duration ?? null,
  }));
}

export async function fetchRaceControl(
  sessionKey: number,
  fetcher: OpenF1Fetcher = fetchOpenF1,
): Promise<RaceControlRow[]> {
  const rows = await fetcher(
    `race_control?session_key=${sessionKey}`,
    openF1RaceControlSchema,
  );
  return rows.map((row) => ({
    category: row.category ?? null,
    message: row.message ?? null,
    flag: row.flag ?? null,
    date: row.date ?? null,
  }));
}

function formatGap(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.trim() || null;
  if (!Number.isFinite(value)) return null;
  return value === 0 ? "—" : `+${value.toFixed(3)}`;
}

export async function fetchIntervals(
  sessionKey: number,
  fetcher: OpenF1Fetcher = fetchOpenF1,
): Promise<IntervalRow[]> {
  const rows = await fetcher(
    `intervals?session_key=${sessionKey}`,
    openF1IntervalsSchema,
  );
  return rows.map((row) => ({
    driverNumber: row.driver_number,
    gapToLeader: formatGap(row.gap_to_leader),
    interval: formatGap(row.interval),
    date: row.date ?? null,
  }));
}

export async function fetchOvertakes(
  sessionKey: number,
  fetcher: OpenF1Fetcher = fetchOpenF1,
): Promise<OvertakeRow[]> {
  const rows = await fetcher(
    `overtakes?session_key=${sessionKey}`,
    openF1OvertakesSchema,
  );
  return rows.map((row) => ({
    overtakingDriverNumber: row.overtaking_driver_number,
    overtakenDriverNumber: row.overtaken_driver_number,
    position: row.position,
    date: row.date ?? null,
  }));
}

export async function fetchLocation(
  sessionKey: number,
  fetcher: OpenF1Fetcher = fetchOpenF1,
): Promise<LocationRow[]> {
  const rows = await fetcher(
    `location?session_key=${sessionKey}`,
    openF1LocationSchema,
  );
  return rows.map((row) => ({
    driverNumber: row.driver_number,
    x: row.x,
    y: row.y,
    z: row.z,
    date: row.date ?? null,
  }));
}

export function clearOpenF1SessionCache(): void {
  sessionCache.clear();
}
