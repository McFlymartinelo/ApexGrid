import type { NormalizedResultRow } from "../classification";
import type { ExtraSessionType, SessionType } from "../domain";
import { canonicalDriverId } from "../driver-identity";
import { constructorMeta, localizeCountry, localizeRaceName, timezoneForCircuit } from "../f1-metadata";
import type {
  CalendarRaceJson,
  ConstructorStandingJson,
  DriverJson,
  DriverStandingJson,
  QualifyingRaceJson,
  RaceResultJson,
  SprintRaceJson,
} from "./schemas";

export type CalendarSession = {
  type: SessionType;
  startsAtUtc: Date;
  endsAtUtc: Date;
  lockAtUtc: Date;
};

/** Read-only weekend sessions (free practices, sprint shootout). */
export type CalendarExtraSession = {
  type: ExtraSessionType;
  startsAtUtc: Date;
  endsAtUtc: Date;
};

export type CalendarGrandPrix = {
  externalId: string;
  round: number;
  name: string;
  circuitName: string;
  /** V2 Lot A — Jolpica `circuitId`, key of `circuit_insights`. */
  circuitExternalId: string;
  country: string;
  timezone: string;
  startsAtUtc: Date;
  endsAtUtc: Date;
  sessions: CalendarSession[];
  /** Free practices and sprint shootout, information only. */
  extraSessions: CalendarExtraSession[];
};

export type CalendarSyncPlan = {
  grandsPrix: CalendarGrandPrix[];
  warnings: string[];
};

export type NormalizedFeedResult = {
  rows: NormalizedResultRow[];
  poleDriverExternalId: string | null;
  fastestLapDataAvailable: boolean;
};

export type DriverStandingEntry = {
  driverExternalId: string;
  position: number;
  constructorId?: string;
  constructorName?: string;
};

/** One row of the official Drivers' Championship table. */
export type NormalizedDriverStanding = {
  driverExternalId: string;
  position: number;
  /** Numeric value formatted with two decimals, ready for `numeric(7,2)`. */
  points: string;
  wins: number;
  constructorId?: string;
  constructorName?: string;
};

/** One row of the official Constructors' Championship table. */
export type NormalizedConstructorStanding = {
  constructorId: string;
  teamName: string;
  teamColorHex: string;
  position: number;
  points: string;
  wins: number;
};

export type NormalizedDriver = {
  externalId: string;
  code: string;
  number: number | null;
  fullName: string;
  /** Jolpica demonym, e.g. "Dutch"; localised by `driver-nationality`. */
  nationality: string | null;
  teamName: string;
  teamColorHex: string;
  isActive: boolean;
};

const HOUR = 60 * 60 * 1000;

function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * HOUR);
}

export function parseJolpicaUtc(
  date: string,
  time: string | undefined,
): Date | null {
  if (!time) return null;
  const iso = time.endsWith("Z") ? `${date}T${time}` : `${date}T${time}Z`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Calendar → GP + sessions, each grid locking when its own session starts. */
export function normalizeCalendar(
  races: readonly CalendarRaceJson[],
  season: number,
): CalendarSyncPlan {
  const warnings: string[] = [];
  const grandsPrix: CalendarGrandPrix[] = [];

  for (const race of races) {
    const round = Number.parseInt(race.round, 10);
    if (!Number.isInteger(round) || round <= 0) {
      warnings.push(`Invalid round "${race.round}" for ${race.raceName}.`);
      continue;
    }

    const raceStart = parseJolpicaUtc(race.date, race.time);
    if (!raceStart) {
      warnings.push(`Missing race time for ${race.raceName} (round ${round}).`);
      continue;
    }

    const qualifyingStart = race.Qualifying
      ? parseJolpicaUtc(race.Qualifying.date, race.Qualifying.time)
      : null;
    if (!qualifyingStart) {
      warnings.push(
        `Missing qualifying time for ${race.raceName} (the race pole bet stays open until the start).`,
      );
    }

    const sessions: CalendarSession[] = [];

    if (qualifyingStart) {
      sessions.push({
        type: "QUALIFYING",
        startsAtUtc: qualifyingStart,
        endsAtUtc: addHours(qualifyingStart, 1),
        lockAtUtc: qualifyingStart,
      });
    }

    // Practices first, then sprint qualifying.
    const extraSessions: CalendarExtraSession[] = [];
    let sprintQualifying: CalendarExtraSession | null = null;

    if (race.Sprint) {
      const sprintStart = parseJolpicaUtc(race.Sprint.date, race.Sprint.time);
      if (!sprintStart) {
        warnings.push(`Missing sprint time for ${race.raceName}.`);
      } else {
        const shootout = race.SprintShootout ?? race.SprintQualifying;
        const shootoutStart = shootout
          ? parseJolpicaUtc(shootout.date, shootout.time)
          : null;
        if (shootoutStart) {
          const timing = {
            type: "SPRINT_QUALIFYING",
            startsAtUtc: shootoutStart,
            endsAtUtc: addHours(shootoutStart, 1),
          } as const;
          sessions.push({ ...timing, lockAtUtc: shootoutStart });
          // Also kept here: this entry receives the OpenF1 lap times.
          sprintQualifying = timing;
        } else {
          warnings.push(
            `Missing shootout time for ${race.raceName}; no sprint qualifying grid.`,
          );
        }
        sessions.push({
          type: "SPRINT",
          startsAtUtc: sprintStart,
          endsAtUtc: addHours(sprintStart, 1),
          lockAtUtc: sprintStart,
        });
      }
    }

    const practiceFeeds = [
      ["FP1", race.FirstPractice],
      ["FP2", race.SecondPractice],
      ["FP3", race.ThirdPractice],
    ] as const;
    for (const [type, feed] of practiceFeeds) {
      if (!feed) continue;
      const startsAtUtc = parseJolpicaUtc(feed.date, feed.time);
      if (!startsAtUtc) continue;
      extraSessions.push({
        type,
        startsAtUtc,
        endsAtUtc: addHours(startsAtUtc, 1),
      });
    }

    if (sprintQualifying) extraSessions.push(sprintQualifying);

    sessions.push({
      type: "RACE",
      startsAtUtc: raceStart,
      endsAtUtc: addHours(raceStart, 2),
      lockAtUtc: raceStart,
    });

    const circuit = race.Circuit;
    grandsPrix.push({
      externalId: `jolpica:${season}:${round}`,
      round,
      name: localizeRaceName(race.raceName),
      circuitName: circuit.circuitName,
      circuitExternalId: circuit.circuitId,
      country: localizeCountry(circuit.Location?.country ?? "—"),
      timezone: timezoneForCircuit(
        circuit.circuitId,
        circuit.Location?.country,
      ),
      startsAtUtc: raceStart,
      endsAtUtc: addHours(raceStart, 2),
      sessions,
      extraSessions,
    });
  }

  return {
    grandsPrix: grandsPrix.sort((a, b) => a.round - b.round),
    warnings,
  };
}

function parsePoints(value: string | undefined): string {
  const points = Number.parseFloat(value ?? "0");
  return Number.isFinite(points) && points >= 0 ? points.toFixed(2) : "0.00";
}

function parseWins(value: string | undefined): number {
  const wins = Number.parseInt(value ?? "0", 10);
  return Number.isInteger(wins) && wins >= 0 ? wins : 0;
}

export function normalizeDriverStandings(
  standings: readonly DriverStandingJson[],
): DriverStandingEntry[] {
  return standings.map((entry, index) => {
    const position = Number.parseInt(entry.position, 10);
    const constructor = entry.Constructors?.[0];
    return {
      driverExternalId: canonicalDriverId(entry.Driver.driverId, entry.Driver),
      position: Number.isInteger(position) && position > 0 ? position : index + 1,
      constructorId: constructor?.constructorId,
      constructorName: constructor?.name,
    };
  });
}

/** Full Drivers' Championship row: rank, points and wins. */
export function normalizeDriverStandingsRows(
  standings: readonly DriverStandingJson[],
): NormalizedDriverStanding[] {
  return standings.map((entry, index) => {
    const position = Number.parseInt(entry.position, 10);
    const constructor = entry.Constructors?.[0];
    return {
      driverExternalId: canonicalDriverId(entry.Driver.driverId, entry.Driver),
      position: Number.isInteger(position) && position > 0 ? position : index + 1,
      points: parsePoints(entry.points),
      wins: parseWins(entry.wins),
      constructorId: constructor?.constructorId,
      constructorName: constructor?.name,
    };
  });
}

export function normalizeConstructorStandings(
  standings: readonly ConstructorStandingJson[],
): NormalizedConstructorStanding[] {
  return standings.map((entry, index) => {
    const position = Number.parseInt(entry.position, 10);
    const meta = constructorMeta(
      entry.Constructor.constructorId,
      entry.Constructor.name,
    );
    return {
      constructorId: entry.Constructor.constructorId,
      teamName: meta.name,
      teamColorHex: meta.color,
      position: Number.isInteger(position) && position > 0 ? position : index + 1,
      points: parsePoints(entry.points),
      wins: parseWins(entry.wins),
    };
  });
}

function deriveCode(familyName: string): string {
  const cleaned = familyName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  return (cleaned.slice(0, 3) || "XXX").padEnd(3, "X");
}

export function normalizeDrivers(
  drivers: readonly DriverJson[],
  standings: readonly DriverStandingEntry[],
  fallbackStandings: readonly DriverStandingEntry[] = [],
): NormalizedDriver[] {
  const teamByDriver = new Map<string, DriverStandingEntry>();
  for (const entry of fallbackStandings) {
    teamByDriver.set(entry.driverExternalId, entry);
  }
  for (const entry of standings) {
    teamByDriver.set(entry.driverExternalId, entry);
  }

  // `drivers.json` lists every driver who took part in any session, including
  // one-off FP1/test drivers. The championship standings only contain race
  // entrants, so they are the reliable "active driver" filter. Before the
  // first race (empty standings) we cannot tell them apart and keep everyone
  // active, which preserves the pre-season behaviour.
  const hasChampionshipEntries = standings.length > 0;
  const championshipDriverIds = new Set(
    standings.map((entry) => entry.driverExternalId),
  );

  return drivers.map((driver) => {
    const externalId = canonicalDriverId(driver.driverId, driver);
    const standing = teamByDriver.get(externalId);
    const team = constructorMeta(
      standing?.constructorId,
      standing?.constructorName ?? "Indépendant",
    );
    const number = driver.permanentNumber
      ? Number.parseInt(driver.permanentNumber, 10)
      : null;

    return {
      externalId,
      code:
        driver.code && /^[A-Z0-9]{3}$/i.test(driver.code)
          ? driver.code.toUpperCase()
          : deriveCode(driver.familyName),
      number:
        number !== null && Number.isInteger(number) && number >= 1 && number <= 99
          ? number
          : null,
      fullName: `${driver.givenName} ${driver.familyName}`.trim(),
      nationality: driver.nationality?.trim() || null,
      teamName: team.name,
      teamColorHex: team.color,
      isActive: !hasChampionshipEntries || championshipDriverIds.has(externalId),
    };
  });
}

function parsePosition(value: string): number | null {
  const position = Number.parseInt(value, 10);
  return Number.isInteger(position) && position > 0 ? position : null;
}

function parseLaps(value: string | undefined): number | null {
  if (value === undefined) return null;
  const laps = Number.parseInt(value, 10);
  return Number.isInteger(laps) && laps >= 0 ? laps : null;
}

function sortRows(rows: NormalizedResultRow[]): NormalizedResultRow[] {
  return rows.sort(
    (a, b) =>
      (a.position ?? Number.MAX_SAFE_INTEGER) -
      (b.position ?? Number.MAX_SAFE_INTEGER),
  );
}

export function normalizeQualifying(
  race: QualifyingRaceJson,
): NormalizedFeedResult {
  const rows = sortRows(
    race.QualifyingResults.map((entry) => ({
      driverExternalId: canonicalDriverId(entry.Driver.driverId, entry.Driver),
      position: parsePosition(entry.position),
      status: "Finished",
      fastestLapRank: null,
    })),
  );

  return {
    rows,
    poleDriverExternalId:
      rows.find((row) => row.position === 1)?.driverExternalId ?? null,
    fastestLapDataAvailable: false,
  };
}

export function normalizeSprint(race: SprintRaceJson): NormalizedFeedResult {
  return {
    rows: sortRows(
      race.SprintResults.map((entry) => ({
        driverExternalId: canonicalDriverId(entry.Driver.driverId, entry.Driver),
        position: parsePosition(entry.position),
        status: entry.status,
        fastestLapRank: null,
        lapsCompleted: parseLaps(entry.laps),
      })),
    ),
    // The shootout result is not exposed by Jolpica: the pole comes from the
    // sprint qualifying session, or from the admin.
    poleDriverExternalId: null,
    fastestLapDataAvailable: false,
  };
}

export function normalizeRace(race: RaceResultJson): NormalizedFeedResult {
  const rows = sortRows(
    race.Results.map((entry) => {
      const rank = entry.FastestLap?.rank
        ? Number.parseInt(entry.FastestLap.rank, 10)
        : null;
      return {
        driverExternalId: canonicalDriverId(entry.Driver.driverId, entry.Driver),
        position: parsePosition(entry.position),
        status: entry.status,
        fastestLapRank: Number.isInteger(rank) ? rank : null,
        lapsCompleted: parseLaps(entry.laps),
      };
    }),
  );

  return {
    rows,
    poleDriverExternalId: null,
    fastestLapDataAvailable: rows.some(
      (row) => row.fastestLapRank !== null,
    ),
  };
}
