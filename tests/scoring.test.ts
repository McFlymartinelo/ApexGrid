import { describe, expect, it } from "vitest";

import {
  buildOfficialSessionResult,
  type NormalizedResultRow,
} from "@/lib/classification";
import type { BetKey } from "@/lib/domain";
import { parseOddToCents } from "@/lib/odds";
import { computePoints, computePotentialScore, scorePrediction } from "@/lib/scoring";
import type {
  DriverOdds,
  PredictionPicks,
  SessionScoreBreakdown,
} from "@/lib/scoring";

const ODDS: DriverOdds[] = [
  { driverExternalId: "LEC", podiumOdd: "1.60", poleOdd: "1.55", fastestLapOdd: "2.10", dnfOdd: "5.50" },
  { driverExternalId: "VER", podiumOdd: "1.35", poleOdd: "1.50", fastestLapOdd: "1.80", dnfOdd: "6.50" },
  { driverExternalId: "NOR", podiumOdd: "1.45", poleOdd: "1.65", fastestLapOdd: "1.95", dnfOdd: "6.00" },
  { driverExternalId: "RUS", podiumOdd: "2.40", poleOdd: "2.80", fastestLapOdd: "3.10", dnfOdd: "4.90" },
  { driverExternalId: "HAM", podiumOdd: "1.95", poleOdd: "2.30", fastestLapOdd: "2.50", dnfOdd: "5.40" },
  { driverExternalId: "GAS", podiumOdd: "6.50", poleOdd: "7.50", fastestLapOdd: "7.80", dnfOdd: "5.50" },
  { driverExternalId: "STR", podiumOdd: "12.50", poleOdd: "13.50", fastestLapOdd: "13.80", dnfOdd: "2.35" },
  { driverExternalId: "BOR", podiumOdd: "15.00", poleOdd: "15.00", fastestLapOdd: "15.00", dnfOdd: "2.25" },
  { driverExternalId: "MIN", podiumOdd: "1.25", poleOdd: "1.25", fastestLapOdd: "1.25", dnfOdd: "15.00" },
  { driverExternalId: "HAL", podiumOdd: "1.30", poleOdd: "1.30", fastestLapOdd: "1.30", dnfOdd: "15.00" },
];

function row(
  driverExternalId: string,
  position: number | null,
  status = "Finished",
  fastestLapRank: number | null = null,
): NormalizedResultRow {
  return { driverExternalId, position, status, fastestLapRank };
}

function raceRows(): NormalizedResultRow[] {
  return [
    row("LEC", 1, "Finished", 3),
    row("VER", 2, "Finished", 2),
    row("NOR", 3, "Finished", 1),
    row("STR", 4, "Retired", 4),
    row("GAS", 5, "Retired", 5),
    row("BOR", 6, "Finished"),
  ];
}

const raceResult = () =>
  buildOfficialSessionResult({
    sessionType: "RACE",
    rows: raceRows(),
    poleDriverExternalId: "LEC",
  });

const EMPTY_PICKS: PredictionPicks = {
  p1: null,
  p2: null,
  p3: null,
  pole: null,
  fastest_lap: null,
  dnf: null,
};

function picks(overrides: Partial<PredictionPicks>): PredictionPicks {
  return { ...EMPTY_PICKS, ...overrides };
}

function score(
  pred: PredictionPicks,
  result = raceResult(),
  odds: readonly DriverOdds[] = ODDS,
  sessionType = result.sessionType,
): SessionScoreBreakdown {
  return scorePrediction({ sessionType, picks: pred, odds, result });
}

function line(result: SessionScoreBreakdown, bet: BetKey) {
  const found = result.lines.find((entry) => entry.bet === bet);
  if (!found) throw new Error(`No line for ${bet}`);
  return found;
}

describe("scorePrediction — podium (§4)", () => {
  it("scores an exact top 3 with integer points", () => {
    const result = score(
      picks({ p1: "LEC", p2: "VER", p3: "NOR", pole: "LEC", fastest_lap: "NOR", dnf: "STR" }),
    );

    expect(result.complete).toBe(true);
    expect(result.total).toBe(236);
    expect(line(result, "p1")).toMatchObject({
      outcome: "EXACT_POSITION",
      percentage: 125,
      points: 50,
      basePoints: 25,
      odd: "1.60",
    });
    expect(line(result, "p2")).toMatchObject({ points: 42, percentage: 125 });
    expect(line(result, "p3")).toMatchObject({ points: 45, percentage: 125 });
    expect(line(result, "pole")).toMatchObject({ outcome: "WIN", points: 23, percentage: 100 });
    expect(line(result, "fastest_lap")).toMatchObject({ outcome: "WIN", points: 29, percentage: 100 });
    expect(line(result, "dnf")).toMatchObject({ outcome: "WIN", points: 47, percentage: 100 });
  });

  it("pays 60% for a podium driver at the wrong rank", () => {
    const result = score(picks({ p1: "VER", p2: "LEC", p3: "NOR" }));

    expect(line(result, "p1")).toMatchObject({
      outcome: "OTHER_PODIUM_POSITION",
      percentage: 60,
      points: 20,
    });
    expect(line(result, "p2")).toMatchObject({ points: 24, percentage: 60 });
    expect(line(result, "p3")).toMatchObject({ outcome: "EXACT_POSITION", points: 45 });
    expect(result.total).toBe(89);
  });

  it("pays a 25% consolation when a podium pick finishes in the points", () => {
    const result = score(picks({ p1: "BOR", p2: "STR", p3: "GAS" }));

    expect(line(result, "p1")).toMatchObject({
      outcome: "TOP10_CONSOLATION",
      points: 94, // 25 × 15.00 × 25 %
      percentage: 25,
    });
    expect(line(result, "p2")).toMatchObject({
      outcome: "TOP10_CONSOLATION",
      points: 78, // 25 × 12.50 × 25 %
      percentage: 25,
    });
    expect(line(result, "p3")).toMatchObject({
      outcome: "TOP10_CONSOLATION",
      points: 41, // 25 × 6.50 × 25 %
      percentage: 25,
    });
    expect(result.total).toBe(213);
    expect(result.complete).toBe(true);
  });

  it("awards nothing when a podium pick finishes outside the top 10", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [
        row("LEC", 1),
        row("VER", 2),
        row("NOR", 3),
        row("BOR", 11),
        row("STR", 12),
        row("GAS", 13),
      ],
      poleDriverExternalId: "LEC",
    });
    const scored = score(picks({ p1: "BOR", p2: "STR", p3: "GAS" }), result);

    for (const bet of ["p1", "p2", "p3"] as const) {
      expect(line(scored, bet)).toMatchObject({
        outcome: "MISS",
        points: 0,
        percentage: null,
      });
      expect(line(scored, bet).odd).not.toBeNull();
    }
    expect(scored.total).toBe(0);
    expect(scored.complete).toBe(true);
  });

  it("scores the rounding case 25 × 1.30 × 60% = 19.5 → 20", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [row("LEC", 1), row("HAL", 2), row("NOR", 3)],
      poleDriverExternalId: "LEC",
    });
    const scored = score(picks({ p1: "HAL" }), result);
    expect(line(scored, "p1")).toMatchObject({
      outcome: "OTHER_PODIUM_POSITION",
      points: 20,
    });
  });
});

describe("scorePrediction — pole, fastest lap, DNF (§2.4, §4)", () => {
  it("scores pole and fastest lap wins and losses", () => {
    const poleMiss = score(picks({ pole: "VER" }));
    expect(line(poleMiss, "pole")).toMatchObject({ outcome: "LOSS", points: 0 });

    const fastestLapMiss = score(picks({ fastest_lap: "VER" }));
    expect(line(fastestLapMiss, "fastest_lap")).toMatchObject({
      outcome: "LOSS",
      points: 0,
    });
  });

  it.each(["Retired", "Did not start", "Disqualified"])(
    "the DNF bet wins on %s",
    (status) => {
      const result = buildOfficialSessionResult({
        sessionType: "RACE",
        rows: [row("LEC", 1), row("VER", 2), row("NOR", 3), row("STR", 4, status)],
        poleDriverExternalId: "LEC",
      });
      const scored = score(picks({ dnf: "STR" }), result);
      expect(line(scored, "dnf")).toMatchObject({
        outcome: "WIN",
        points: 47,
        percentage: 100,
      });
    },
  );

  it("does not award fastest lap to a non-finisher with rank 1", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [
        row("LEC", 1, "Finished", 2),
        row("STR", 2, "Retired", 1),
        row("NOR", 3, "Finished", 3),
      ],
      poleDriverExternalId: "LEC",
    });
    const scored = score(picks({ fastest_lap: "STR" }), result);
    expect(line(scored, "fastest_lap")).toMatchObject({
      outcome: "LOSS",
      points: 0,
    });
  });

  it("keeps scoring pending when the fastest-lap feed is incomplete", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [row("LEC", 1), row("VER", 2), row("NOR", 3)],
      poleDriverExternalId: "LEC",
    });
    const scored = score(picks({ fastest_lap: "NOR" }), result);
    expect(line(scored, "fastest_lap")).toMatchObject({
      outcome: "PENDING_RESULT",
      points: 0,
    });
    expect(scored.complete).toBe(false);
  });

  it("handles an absent pole reference as pending, not as a loss", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: raceRows(),
      poleDriverExternalId: null,
    });
    const scored = score(picks({ pole: "LEC" }), result);
    expect(line(scored, "pole")).toMatchObject({ outcome: "PENDING_RESULT" });
    expect(scored.complete).toBe(false);
  });
});

describe("scorePrediction — missing picks, extremes, completeness", () => {
  it("scores an entirely empty prediction as zero, without pending", () => {
    const result = score(EMPTY_PICKS);
    expect(result.lines).toHaveLength(13);
    expect(result.lines.every((entry) => entry.outcome === "NOT_PREDICTED")).toBe(true);
    expect(result.total).toBe(0);
    expect(result.complete).toBe(true);
  });

  it("computes extreme odds without float drift", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [row("MIN", 1), row("BOR", 2), row("NOR", 3)],
      poleDriverExternalId: "MIN",
    });
    const scored = score(picks({ p1: "MIN", p2: "BOR" }), result);
    expect(line(scored, "p1")).toMatchObject({ points: 39 });
    expect(line(scored, "p2")).toMatchObject({ points: 469 });
    expect(computePoints(25, "1.25", 125)).toBe(39);
    expect(computePoints(25, "15.00", 125)).toBe(469);
  });

  it("marks a missing odds row as incomplete", () => {
    const scored = score(picks({ p1: "GHOST" }));
    expect(line(scored, "p1")).toMatchObject({
      outcome: "MISSING_ODDS",
      points: 0,
    });
    expect(scored.complete).toBe(false);
  });

  it("keeps podium lines pending when the official top 3 is incomplete", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [row("LEC", 1), row("VER", 2)],
      poleDriverExternalId: "LEC",
    });
    const scored = score(
      picks({ p1: "LEC", p2: "VER", p3: "NOR" }),
      result,
    );
    expect(
      scored.lines
        .filter((entry) => ["p1", "p2", "p3"].includes(entry.bet))
        .every((entry) => entry.outcome === "PENDING_RESULT"),
    ).toBe(true);
    expect(scored.complete).toBe(false);
  });

  it("never mutates its input and is idempotent", () => {
    const pred = picks({ p1: "LEC", p2: "VER", p3: "NOR", dnf: "STR" });
    const result = raceResult();
    const input = { sessionType: "RACE" as const, picks: pred, odds: ODDS, result };
    const snapshot = JSON.stringify(input);

    const first = scorePrediction(input);
    const second = scorePrediction(input);

    expect(second).toEqual(first);
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it("guarantees that the total equals the sum of integer lines", () => {
    const scored = score(
      picks({ p1: "LEC", p2: "VER", p3: "NOR", pole: "LEC", fastest_lap: "NOR", dnf: "STR" }),
    );
    expect(scored.lines.every((entry) => Number.isInteger(entry.points))).toBe(true);
    expect(scored.total).toBe(
      scored.lines.reduce((sum, entry) => sum + entry.points, 0),
    );
  });

  it("never drifts: every combination stays on integer cents", () => {
    for (const odd of ["1.25", "1.30", "1.37", "9.99", "15.00"]) {
      for (const percentage of [60, 100, 125] as const) {
        const points = computePoints(25, odd, percentage);
        expect(Number.isInteger(points)).toBe(true);
        expect(points).toBe(
          Math.round((25 * parseOddToCents(odd) * percentage) / 10000),
        );
      }
    }
  });

  it("rejects a result whose session type does not match", () => {
    const result = buildOfficialSessionResult({
      sessionType: "QUALIFYING",
      rows: [row("LEC", 1)],
    });
    expect(() => score(EMPTY_PICKS, result, ODDS, "RACE")).toThrow(
      /does not match/,
    );
  });
});

describe("scorePrediction — session matrix (§2.2)", () => {
  it("scores only the three podium bets in qualifying", () => {
    const result = buildOfficialSessionResult({
      sessionType: "QUALIFYING",
      rows: [row("LEC", 1), row("VER", 2), row("NOR", 3)],
    });
    const scored = score(
      picks({ p1: "LEC", p2: "VER", p3: "NOR", pole: "LEC", fastest_lap: "NOR", dnf: "STR" }),
      result,
    );
    expect(scored.lines.map((entry) => entry.bet)).toEqual(["p1", "p2", "p3"]);
    expect(scored.total).toBe(137);
    expect(scored.complete).toBe(true);
  });

  it("uses the manual shootout pole and never offers fastest lap in a sprint", () => {
    const sprintRows = [
      row("RUS", 1),
      row("LEC", 2),
      row("HAM", 3),
      row("STR", 4, "Retired"),
    ];
    const result = buildOfficialSessionResult({
      sessionType: "SPRINT",
      rows: sprintRows,
      poleDriverExternalId: "LEC",
    });
    const scored = score(
      picks({ p1: "RUS", p2: "LEC", p3: "HAM", pole: "LEC", dnf: "STR", fastest_lap: "HAM" }),
      result,
    );

    expect(scored.lines.map((entry) => entry.bet)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4",
      "p5",
      "p6",
      "p7",
      "p8",
      "p9",
      "p10",
      "pole",
      "dnf",
    ]);
    expect(line(scored, "pole")).toMatchObject({ outcome: "WIN", points: 23 });
    expect(scored.lines.some((entry) => entry.bet === "fastest_lap")).toBe(false);
    expect(scored.complete).toBe(true);
  });

  it("keeps the sprint pole pending until the shootout result is entered", () => {
    const result = buildOfficialSessionResult({
      sessionType: "SPRINT",
      rows: [row("RUS", 1), row("LEC", 2), row("HAM", 3)],
    });
    const scored = score(picks({ p1: "RUS", p2: "LEC", p3: "HAM", pole: "LEC" }), result);

    expect(line(scored, "pole")).toMatchObject({ outcome: "PENDING_RESULT" });
    expect(scored.complete).toBe(false);
  });
});

describe("scorePrediction — Top 10 extension (§4)", () => {
  function top10Result() {
    return buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [
        row("LEC", 1, "Finished", 3),
        row("VER", 2, "Finished", 2),
        row("NOR", 3, "Finished", 1),
        row("RUS", 4),
        row("HAM", 5),
        row("GAS", 6),
        row("STR", 7),
        row("BOR", 8),
        row("MIN", 9),
        row("HAL", 10),
      ],
      poleDriverExternalId: "LEC",
    });
  }

  it("scores an exact P4–P10 with the 15-point base and 125 %", () => {
    const scored = score(
      picks({
        p4: "RUS",
        p5: "HAM",
        p6: "GAS",
        p10: "HAL",
      }),
      top10Result(),
    );

    expect(line(scored, "p4")).toMatchObject({
      outcome: "EXACT_POSITION",
      basePoints: 15,
      percentage: 125,
      points: 45, // 15 × 2.40 × 125 %
    });
    expect(line(scored, "p5")).toMatchObject({
      outcome: "EXACT_POSITION",
      points: 37, // 15 × 1.95 × 125 % = 36,5625 → 37
    });
    expect(line(scored, "p6")).toMatchObject({
      outcome: "EXACT_POSITION",
      points: 122, // 15 × 6.50 × 125 % = 121,875 → 122
    });
    expect(line(scored, "p10")).toMatchObject({
      outcome: "EXACT_POSITION",
      points: 24, // 15 × 1.30 × 125 % = 24,375 → 24
    });
  });

  it("pays 50 % when the driver is in the top 10 at another position (±6)", () => {
    const scored = score(
      picks({ p4: "BOR", p5: "RUS", p10: "RUS" }),
      top10Result(),
    );

    // BOR finishes P8: |8-4| = 4 → 50 %.
    expect(line(scored, "p4")).toMatchObject({
      outcome: "OTHER_TOP10_POSITION",
      percentage: 50,
      points: 113, // 15 × 15.00 × 50 % = 112,5 → 113
    });
    // RUS finishes P4: |4-5| = 1 → 50 %.
    expect(line(scored, "p5")).toMatchObject({
      outcome: "OTHER_TOP10_POSITION",
      points: 18, // 15 × 2.40 × 50 %
    });
  });

  it("pays nothing outside the top 10 or beyond the ±6 window", () => {
    const outside = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [
        row("LEC", 1),
        row("VER", 2),
        row("NOR", 3),
        row("RUS", 4),
        row("HAM", 5),
        row("GAS", 6),
        row("STR", 11),
      ],
      poleDriverExternalId: "LEC",
    });
    const scored = score(picks({ p4: "STR" }), outside);
    expect(line(scored, "p4")).toMatchObject({ outcome: "MISS", points: 0 });

    // Predicted P10, actual P1: |1-10| = 9 → outside the ±6 window.
    const far = score(picks({ p10: "LEC" }), top10Result());
    expect(line(far, "p10")).toMatchObject({ outcome: "MISS", points: 0 });
  });

  it("includes P4–P10 in the live potential", () => {
    const potential = computePotentialScore({
      sessionType: "RACE",
      picks: picks({
        p1: "LEC",
        p2: "VER",
        p3: "NOR",
        p4: "RUS",
        p5: "HAM",
      }),
      odds: ODDS,
    });
    expect(potential.lines.map((entry) => entry.bet)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4",
      "p5",
    ]);
    expect(potential.lines.find((entry) => entry.bet === "p4")?.basePoints).toBe(
      15,
    );
  });
});

describe("computePotentialScore — live max (Phase 4)", () => {
  it("assumes an exact podium and sums the full race", () => {
    const result = computePotentialScore({
      sessionType: "RACE",
      picks: picks({
        p1: "LEC",
        p2: "VER",
        p3: "NOR",
        pole: "LEC",
        fastest_lap: "NOR",
        dnf: "STR",
      }),
      odds: ODDS,
    });

    expect(result.total).toBe(236);
    expect(result.lines.map((line) => line.bet)).toEqual([
      "p1",
      "p2",
      "p3",
      "pole",
      "fastest_lap",
      "dnf",
    ]);
    expect(result.lines.every((line) => Number.isInteger(line.points))).toBe(
      true,
    );
  });

  it("returns zero and no line for an empty grid", () => {
    expect(
      computePotentialScore({
        sessionType: "RACE",
        picks: EMPTY_PICKS,
        odds: ODDS,
      }),
    ).toEqual({ total: 0, lines: [] });
  });

  it("only includes available bets", () => {
    const racePicks = picks({
      p1: "RUS",
      p2: "LEC",
      p3: "HAM",
      pole: "LEC",
      dnf: "STR",
      fastest_lap: "HAM",
    });

    const sprint = computePotentialScore({
      sessionType: "SPRINT",
      picks: racePicks,
      odds: ODDS,
    });
    expect(sprint.lines.map((line) => line.bet)).toEqual([
      "p1",
      "p2",
      "p3",
      "pole",
      "dnf",
    ]);
    expect(sprint.total).toBe(256);

    const qualifying = computePotentialScore({
      sessionType: "QUALIFYING",
      picks: picks({ p1: "LEC", p2: "VER", p3: "NOR" }),
      odds: ODDS,
    });
    expect(qualifying.lines).toHaveLength(3);
    expect(qualifying.total).toBe(137);
  });

  it("keeps a picked driver without odds at zero", () => {
    const result = computePotentialScore({
      sessionType: "RACE",
      picks: picks({ p1: "GHOST" }),
      odds: ODDS,
    });
    expect(result.lines[0]).toMatchObject({
      bet: "p1",
      odd: null,
      points: 0,
    });
    expect(result.total).toBe(0);
  });
});
