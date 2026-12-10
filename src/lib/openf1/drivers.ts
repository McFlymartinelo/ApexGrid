import { z } from "zod";

import { getOpenF1Client, type OpenF1Client } from "./client";

/**
 * Driver headshots from OpenF1 (2023+).
 *
 * `/drivers` requires a `session_key`, so we first resolve the season's latest
 * session. The returned URLs point at the official F1 media CDN and are used
 * as-is by the UI; nulls are skipped so a missing photo never wipes a known one.
 */

/** OpenF1 historical data starts with the 2023 season. */
export const OPENF1_FIRST_SEASON = 2023;

const sessionsSchema = z.array(
  z.object({
    session_key: z.number(),
    session_name: z.string(),
    date_start: z.string(),
  }),
);

const driversSchema = z.array(
  z.object({
    driver_number: z.number(),
    name_acronym: z.string(),
    headshot_url: z.string().nullable().optional(),
  }),
);

export type DriverHeadshotMap = ReadonlyMap<string, string>;

/** Key: uppercase three-letter acronym (`VER`), value: headshot URL. */
export async function fetchDriverHeadshots(
  seasonYear: number,
  client: OpenF1Client = getOpenF1Client(),
): Promise<DriverHeadshotMap> {
  if (seasonYear < OPENF1_FIRST_SEASON) return new Map();

  const sessions = await client.fetchJson(
    `sessions?year=${seasonYear}`,
    sessionsSchema,
  );
  if (sessions.length === 0) return new Map();

  // Querying the season opener and finale covers drivers who left or joined
  // mid-season, without one OpenF1 call per meeting.
  const sorted = [...sessions].sort(
    (a, b) => Date.parse(a.date_start) - Date.parse(b.date_start),
  );
  const races = sorted.filter((session) => session.session_name === "Race");
  const targets =
    races.length > 0
      ? [races[0]!, races[races.length - 1]!]
      : [sorted[sorted.length - 1]!];

  const headshots = new Map<string, string>();
  for (const session of new Set(targets)) {
    const drivers = await client.fetchJson(
      `drivers?session_key=${session.session_key}`,
      driversSchema,
    );
    for (const driver of drivers) {
      if (!driver.headshot_url) continue;
      headshots.set(
        driver.name_acronym.trim().toUpperCase(),
        driver.headshot_url,
      );
    }
  }
  return headshots;
}
