import type { CircuitInsightWinner } from "./db/schema";
import { constructorMeta, localizeRaceName } from "./f1-metadata";
import { parseJolpicaUtc } from "./jolpica/normalize";
import type { CircuitWinnerRaceJson } from "./jolpica/schemas";

/**
 * V2 Lot A §2.1 — pure circuit-insight helpers: last winners, Safety-Car rate.
 */

export type CircuitWinnerEdition = CircuitInsightWinner & {
  /** Used only to resolve the OpenF1 session; never stored. */
  startsAtUtc: Date;
};

/**
 * Keeps the last `limit` editions (one per season, most recent first). The
 * Jolpica endpoint returns every winner at the circuit since 1950.
 */
export function normalizeCircuitWinners(
  races: readonly CircuitWinnerRaceJson[],
  limit = 3,
): CircuitWinnerEdition[] {
  const bySeason = new Map<number, CircuitWinnerEdition>();

  for (const race of races) {
    const year = Number.parseInt(race.season, 10);
    const round = Number.parseInt(race.round, 10);
    if (!Number.isInteger(year) || !Number.isInteger(round) || round <= 0) {
      continue;
    }

    const winner = race.Results[0];
    if (!winner) continue;

    const startsAtUtc = parseJolpicaUtc(race.date, race.time);
    if (!startsAtUtc) continue;

    const team = constructorMeta(
      winner.Constructor.constructorId,
      winner.Constructor.name,
    );
    const edition: CircuitWinnerEdition = {
      year,
      round,
      raceName: localizeRaceName(race.raceName),
      driverName: `${winner.Driver.givenName} ${winner.Driver.familyName}`.trim(),
      teamName: team.name,
      startsAtUtc,
    };

    const current = bySeason.get(year);
    if (!current || startsAtUtc > current.startsAtUtc) {
      bySeason.set(year, edition);
    }
  }

  return [...bySeason.values()]
    .sort((a, b) => b.startsAtUtc.getTime() - a.startsAtUtc.getTime())
    .slice(0, limit);
}

/** 0–100 integer, null when no edition could be resolved. */
export function computeSafetyCarRatePct(
  values: readonly boolean[],
): number | null {
  if (values.length === 0) return null;
  const deployed = values.filter(Boolean).length;
  return Math.round((deployed * 100) / values.length);
}
