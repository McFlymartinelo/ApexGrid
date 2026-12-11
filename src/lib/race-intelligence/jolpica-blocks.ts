import { fetchJolpica } from "../jolpica/client";
import {
  jolpicaLapsSchema,
  jolpicaPitStopsSchema,
} from "./schemas";
import type { JolpicaPitStopRow, LapRow } from "./types";

/** V3 — Jolpica official timing blocks (server/worker only). */

export type JolpicaFetcher = <T>(
  path: string,
  schema: import("zod").ZodType<T>,
) => Promise<T>;

const PAGE_SIZE = 100;
const MAX_PAGES = 50;

/** `1:41.712` → 101.712, `41.712` → 41.712. Null on malformed input. */
export function parseJolpicaLapTime(
  value: string | null | undefined,
): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;

  const parts = trimmed.split(":");
  let seconds = 0;
  for (const part of parts) {
    const parsed = Number.parseFloat(part);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    seconds = seconds * 60 + parsed;
  }
  return seconds > 0 ? seconds : null;
}

/**
 * Jolpica paginates `/laps` by timing rows, not by lap objects: a page can
 * split a lap's Timings. We therefore merge by `(driverId, lap)`.
 */
export async function fetchSessionLaps(
  season: number,
  round: number,
  fetcher: JolpicaFetcher = fetchJolpica,
): Promise<LapRow[]> {
  const byDriverLap = new Map<string, LapRow>();
  let offset = 0;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await fetcher(
      `${season}/${round}/laps.json?limit=${PAGE_SIZE}&offset=${offset}`,
      jolpicaLapsSchema,
    );

    const total = Number.parseInt(data.MRData.total, 10);
    const table = data.MRData.LapTable ?? data.MRData.RaceTable;
    if (!table) break;
    let received = 0;

    for (const race of table.Races) {
      for (const lap of race.Laps) {
        const lapNumber = Number.parseInt(lap.number, 10);
        if (!Number.isInteger(lapNumber) || lapNumber <= 0) continue;

        for (const timing of lap.Timings) {
          received += 1;
          const position = timing.position
            ? Number.parseInt(timing.position, 10)
            : null;
          const key = `${timing.driverId}:${lapNumber}`;
          byDriverLap.set(key, {
            driverExternalId: timing.driverId,
            lap: lapNumber,
            position:
              position !== null && Number.isInteger(position) ? position : null,
            timeSec: parseJolpicaLapTime(timing.time),
          });
        }
      }
    }

    offset += received;
    if (received === 0 || !Number.isFinite(total) || offset >= total) break;
  }

  return [...byDriverLap.values()].sort(
    (a, b) =>
      a.driverExternalId.localeCompare(b.driverExternalId) || a.lap - b.lap,
  );
}

export async function fetchSessionPitStops(
  season: number,
  round: number,
  fetcher: JolpicaFetcher = fetchJolpica,
): Promise<JolpicaPitStopRow[]> {
  const byKey = new Map<string, JolpicaPitStopRow>();
  let offset = 0;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await fetcher(
      `${season}/${round}/pitstops.json?limit=${PAGE_SIZE}&offset=${offset}`,
      jolpicaPitStopsSchema,
    );

    const total = Number.parseInt(data.MRData.total, 10);
    const table = data.MRData.PitStopTable ?? data.MRData.RaceTable;
    if (!table) break;
    let received = 0;

    for (const race of table.Races) {
      for (const stop of race.PitStops) {
        received += 1;
        const lap = Number.parseInt(stop.lap, 10);
        if (!Number.isInteger(lap) || lap <= 0) continue;
        const duration = stop.duration ? Number.parseFloat(stop.duration) : null;
        byKey.set(`${stop.driverId}:${lap}:${stop.stop ?? "1"}`, {
          driverExternalId: stop.driverId,
          lap,
          durationSec:
            duration !== null && Number.isFinite(duration) ? duration : null,
        });
      }
    }

    offset += received;
    if (received === 0 || !Number.isFinite(total) || offset >= total) break;
  }

  return [...byKey.values()].sort(
    (a, b) =>
      a.driverExternalId.localeCompare(b.driverExternalId) || a.lap - b.lap,
  );
}
