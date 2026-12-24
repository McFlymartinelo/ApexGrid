import { requiredPositionCount, type SessionType } from "./domain";
import { driverCar, type DriverCar } from "./driver-car";
import { finishersByPlace, isPlaceLine } from "./grid-arrival";
import type { ScoreBreakdownLine } from "./scoring";
import type { WeekendDriver, WeekendOfficialResultView } from "./weekend-types";

export type LeagueRaceMember = {
  userId: string;
  displayName: string;
  avatarSeed: string;
  avatarColor?: string | null;
  avatarVersion?: number | null;
  isMe: boolean;
};

export type LeagueRacer = LeagueRaceMember & {
  /** Car of the winner this player predicted. */
  car: DriverCar | null;
  /** Points per step, in the order of `LeagueRace.steps`. */
  gains: number[];
  /** Steps where the place was exact. */
  exact: boolean[];
  total: number;
};

export type LeagueRace = {
  leagueId: string;
  sessionId: string;
  title: string;
  /** Last place first, then the bonus points when somebody has some. */
  steps: string[];
  racers: LeagueRacer[];
};

/** Cars that fit side by side on a phone. */
export const MAX_LANES = 5;

/** Best first; same rule as the league ranking for equal scores (A→Z). */
export function compareRacers(
  a: { points: number; name: string },
  b: { points: number; name: string },
): number {
  return b.points - a.points || a.name.localeCompare(b.name, "fr");
}

export function buildLeagueRace({
  leagueId,
  sessionId,
  sessionType,
  title,
  members,
  scores,
  result,
  drivers,
  seasonYear,
}: {
  leagueId: string;
  sessionId: string;
  sessionType: SessionType;
  title: string;
  members: readonly LeagueRaceMember[];
  scores: readonly {
    userId: string;
    total: number;
    lines: readonly ScoreBreakdownLine[];
  }[];
  result: WeekendOfficialResultView;
  drivers: readonly WeekendDriver[];
  seasonYear: number;
}): LeagueRace | null {
  const finishers = finishersByPlace(
    result,
    requiredPositionCount(sessionType),
  );
  if (finishers.every((driver) => driver === null)) return null;

  const byExternal = new Map(
    drivers.map((driver) => [driver.externalId, driver]),
  );
  const places = finishers
    .map((driver, index) => ({ driver, position: index + 1 }))
    .reverse();

  const racers = members.flatMap((member): LeagueRacer[] => {
    const score = scores.find((entry) => entry.userId === member.userId);
    const lines =
      score?.lines.filter(
        (line) => isPlaceLine(line) && line.driverExternalId,
      ) ?? [];
    if (!score || lines.length === 0) return [];

    const lineAt = places.map(({ driver }) =>
      driver
        ? lines.find((line) => line.driverExternalId === driver.externalId)
        : undefined,
    );
    const gains = lineAt.map((line) => line?.points ?? 0);
    const winner = byExternal.get(
      lines.find((line) => line.bet === "p1")?.driverExternalId ?? "",
    );
    return [
      {
        ...member,
        car: winner ? driverCar(winner, drivers, seasonYear) : null,
        gains: [
          ...gains,
          score.total - gains.reduce((sum, points) => sum + points, 0),
        ],
        exact: [
          ...lineAt.map((line) => line?.outcome === "EXACT_POSITION"),
          false,
        ],
        total: score.total,
      },
    ];
  });
  if (racers.length < 2) return null;

  const hasExtra = racers.some((racer) => racer.gains.at(-1) !== 0);
  return {
    leagueId,
    sessionId,
    title,
    steps: [
      ...places.map(({ driver, position }) =>
        driver
          ? `P${position}, ${driverCar(driver, drivers, seasonYear).name}`
          : `P${position}`,
      ),
      ...(hasExtra ? ["Bonus et jokers"] : []),
    ],
    racers: hasExtra
      ? racers
      : racers.map((racer) => ({
          ...racer,
          gains: racer.gains.slice(0, -1),
          exact: racer.exact.slice(0, -1),
        })),
  };
}

/**
 * The best players, always with the viewer, in an order that does not give
 * the result away: the viewer first, then A→Z.
 */
export function pickLanes(racers: readonly LeagueRacer[]): LeagueRacer[] {
  const ranked = [...racers].sort((a, b) =>
    compareRacers(
      { points: a.total, name: a.displayName },
      { points: b.total, name: b.displayName },
    ),
  );
  const lanes = ranked.slice(0, MAX_LANES);
  const me = ranked.find((racer) => racer.isMe);
  if (me && !lanes.includes(me)) lanes[lanes.length - 1] = me;
  return lanes.sort(
    (a, b) =>
      Number(b.isMe) - Number(a.isMe) ||
      a.displayName.localeCompare(b.displayName, "fr"),
  );
}
