import { describe, expect, it } from "vitest";

import { buildGridArrival } from "@/lib/grid-arrival";
import { EMPTY_PICKS } from "@/lib/grid-picks";
import {
  MAX_LANES,
  buildLeagueRace,
  pickLanes,
  type LeagueRacer,
} from "@/lib/league-race";
import type { ScoreBreakdownLine, ScoreOutcome } from "@/lib/scoring";
import type {
  SessionScoreView,
  WeekendDriver,
  WeekendOfficialResultView,
} from "@/lib/weekend-types";

function driver(externalId: string, teamName: string): WeekendDriver {
  return {
    id: `db-${externalId}`,
    externalId,
    code: externalId,
    number: 1,
    fullName: `Prénom ${externalId}`,
    teamName,
    teamColorHex: "#ffffff",
    headshotUrl: null,
    isActive: true,
  };
}

const DRIVERS = [
  driver("Norris", "McLaren"),
  driver("Piastri", "McLaren"),
  driver("Russell", "Mercedes"),
  driver("Leclerc", "Ferrari"),
];

function line(
  bet: ScoreBreakdownLine["bet"],
  driverExternalId: string,
  points: number,
  outcome: ScoreOutcome,
): ScoreBreakdownLine {
  return {
    bet,
    driverExternalId,
    odd: "2.00",
    basePoints: 25,
    percentage: null,
    points,
    outcome,
  };
}

/** Official order: Russell, Norris, Leclerc. */
const RESULT: WeekendOfficialResultView = {
  podium: [],
  poleDriver: null,
  fastestLapDriver: null,
  nonFinishers: [],
  classification: ["Russell", "Norris", "Leclerc", "Piastri"].map(
    (name, index) => ({
      position: index + 1,
      driver: DRIVERS.find((entry) => entry.externalId === name)!,
      category: "FINISHER",
      lapsCompleted: null,
    }),
  ),
};

const LINES = [
  line("p1", "Russell", 63, "EXACT_POSITION"),
  line("p2", "Piastri", 0, "MISS"),
  line("p3", "Norris", 30, "OTHER_PODIUM_POSITION"),
  line("fastest_lap", "Norris", 20, "WIN"),
];

const SCORE: SessionScoreView = {
  status: "FINAL",
  total: 226,
  complete: true,
  lines: LINES,
  version: 2,
  subtotal: 113,
  jokers: { drsDouble: true, dnfShield: false },
  streak: null,
};

const ARRIVAL_INPUT = {
  sessionType: "QUALIFYING",
  picks: { ...EMPTY_PICKS, p1: "Russell", p2: "Piastri", p3: "Norris" },
  score: SCORE,
  result: RESULT,
  drivers: DRIVERS,
  seasonYear: 2026,
} as const;

describe("buildGridArrival", () => {
  it("moves each car from its predicted place to its official one", () => {
    const arrival = buildGridArrival(ARRIVAL_INPUT)!;
    expect(
      arrival.cars.map((car) => [car.driverExternalId, car.from, car.to]),
    ).toEqual([
      ["Russell", 0, 0],
      ["Piastri", 1, null],
      ["Norris", 2, 1],
      ["Leclerc", null, 2],
    ]);
    expect(arrival.cars[1]!.driver).toMatchObject({ car: "MCL", teammate: 1 });
  });

  it("gives the points to the place where the driver finished", () => {
    const arrival = buildGridArrival(ARRIVAL_INPUT)!;
    expect(
      arrival.slots.map((slot) => [
        slot.finisherName,
        slot.points,
        slot.exact,
        slot.predictedPosition,
      ]),
    ).toEqual([
      ["Russell", 63, true, 1],
      ["Norris", 30, false, 3],
      ["Leclerc", 0, false, null],
    ]);
  });

  it("ends on the real total, bonus bets and jokers included", () => {
    const arrival = buildGridArrival(ARRIVAL_INPUT)!;
    expect(arrival).toMatchObject({
      placePoints: 93,
      extraPoints: 133,
      total: 226,
      exactCount: 1,
    });
  });

  it("needs a prediction, a complete score and a result", () => {
    expect(buildGridArrival({ ...ARRIVAL_INPUT, picks: null })).toBeNull();
    expect(buildGridArrival({ ...ARRIVAL_INPUT, result: null })).toBeNull();
    expect(
      buildGridArrival({
        ...ARRIVAL_INPUT,
        score: { ...SCORE, complete: false },
      }),
    ).toBeNull();
  });
});

function member(userId: string, isMe = false) {
  return { userId, displayName: userId, avatarSeed: userId, isMe };
}

const RACE_INPUT = {
  leagueId: "league",
  sessionId: "session",
  sessionType: "QUALIFYING",
  title: "Monaco",
  members: [member("moi", true), member("léa"), member("sans grille")],
  scores: [
    { userId: "moi", total: 226, lines: LINES },
    {
      userId: "léa",
      total: 40,
      lines: [line("p1", "Norris", 40, "OTHER_PODIUM_POSITION")],
    },
    { userId: "sans grille", total: 0, lines: [] },
  ],
  result: RESULT,
  drivers: DRIVERS,
  seasonYear: 2026,
} as const;

describe("buildLeagueRace", () => {
  it("reveals the last place first and adds up to the real totals", () => {
    const race = buildLeagueRace(RACE_INPUT)!;
    expect(race.steps).toEqual([
      "P3, Leclerc",
      "P2, Norris",
      "P1, Russell",
      "Bonus et jokers",
    ]);
    expect(race.racers.map((racer) => racer.gains)).toEqual([
      [0, 30, 63, 133],
      [0, 40, 0, 0],
    ]);
    for (const racer of race.racers) {
      expect(racer.gains.reduce((sum, gain) => sum + gain, 0)).toBe(
        racer.total,
      );
    }
    expect(race.racers.map((racer) => racer.car?.car)).toEqual(["MER", "MCL"]);
  });

  it("leaves the bonus step out when nobody has any", () => {
    const race = buildLeagueRace({
      ...RACE_INPUT,
      scores: [{ ...RACE_INPUT.scores[0], total: 93 }, RACE_INPUT.scores[1]],
    })!;
    expect(race.steps).toHaveLength(3);
    expect(race.racers[0]!.gains).toHaveLength(3);
  });

  it("needs two players", () => {
    expect(
      buildLeagueRace({ ...RACE_INPUT, scores: [RACE_INPUT.scores[0]] }),
    ).toBeNull();
  });
});

describe("pickLanes", () => {
  it("keeps the best players and the viewer, without giving the order away", () => {
    const racers = ["g", "f", "e", "d", "c", "b", "a"].map(
      (name, index): LeagueRacer => ({
        ...member(name, name === "a"),
        car: null,
        gains: [],
        exact: [],
        total: 100 - index,
      }),
    );
    const lanes = pickLanes(racers).map((racer) => racer.userId);
    expect(lanes).toEqual(["a", "d", "e", "f", "g"]);
    expect(lanes).toHaveLength(MAX_LANES);
  });
});
