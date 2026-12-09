import { describe, expect, it } from "vitest";

import type { ScoreBreakdownLine } from "@/lib/scoring";
import {
  applyRaceToStreak,
  computeRaceStreak,
  computeRaceStreakRun,
  countExactPodiumPositions,
  raceSignalFromScore,
  streakMultiplierPct,
  type RaceStreakSignal,
} from "@/lib/streak";

const HIT: RaceStreakSignal = { kind: "SCORED", exactPodiumPositions: 1 };
const MISS: RaceStreakSignal = { kind: "SCORED", exactPodiumPositions: 0 };
const NO_GRID: RaceStreakSignal = { kind: "NO_GRID" };
const CANCELLED: RaceStreakSignal = { kind: "CANCELLED" };

function line(
  bet: ScoreBreakdownLine["bet"],
  outcome: ScoreBreakdownLine["outcome"],
): ScoreBreakdownLine {
  return {
    bet,
    driverExternalId: "X",
    odd: "2.00",
    basePoints: 25,
    percentage: outcome === "EXACT_POSITION" ? 125 : null,
    points: outcome === "EXACT_POSITION" ? 63 : 0,
    outcome,
  };
}

describe("streakMultiplierPct (§1.4)", () => {
  it("follows the frozen ladder 0 to 6", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(streakMultiplierPct)).toEqual([
      100, 100, 100, 110, 120, 130, 130,
    ]);
  });

  it("rejects invalid streaks", () => {
    expect(() => streakMultiplierPct(-1)).toThrow();
    expect(() => streakMultiplierPct(1.5)).toThrow();
  });
});

describe("applyRaceToStreak (§1.4)", () => {
  it("increments on at least one exact podium position", () => {
    expect(applyRaceToStreak(0, HIT)).toBe(1);
    expect(applyRaceToStreak(4, HIT)).toBe(5);
  });

  it("resets on zero exact position", () => {
    expect(applyRaceToStreak(4, MISS)).toBe(0);
  });

  it("resets on a missing grid", () => {
    expect(applyRaceToStreak(4, NO_GRID)).toBe(0);
  });

  it("ignores a cancelled GP", () => {
    expect(applyRaceToStreak(4, CANCELLED)).toBe(4);
  });
});

describe("computeRaceStreak", () => {
  it("uses the streak before the race for the multiplier", () => {
    expect(computeRaceStreak(2, HIT)).toMatchObject({
      before: 2,
      percentage: 100,
      after: 3,
      skipped: false,
    });
    expect(computeRaceStreak(3, HIT)).toMatchObject({
      before: 3,
      percentage: 110,
      after: 4,
      skipped: false,
    });
    expect(computeRaceStreak(5, HIT)).toMatchObject({
      percentage: 130,
      after: 6,
    });
  });

  it("marks a cancelled GP as skipped without breaking the run", () => {
    expect(computeRaceStreak(3, CANCELLED)).toMatchObject({
      before: 3,
      percentage: 100,
      after: 3,
      skipped: true,
    });
  });
});

describe("computeRaceStreakRun — cascade pure (§1.4)", () => {
  it("computes the whole ladder in round order", () => {
    const states = computeRaceStreakRun([HIT, HIT, HIT, HIT, HIT, HIT]);
    expect(states.map((state) => state.before)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(states.map((state) => state.percentage)).toEqual([
      100, 100, 100, 110, 120, 130,
    ]);
    expect(states.map((state) => state.after)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("ignores a cancelled GP anywhere in the run", () => {
    const states = computeRaceStreakRun([HIT, CANCELLED, HIT]);
    expect(states.map((state) => state.after)).toEqual([1, 1, 2]);
    expect(states.map((state) => state.percentage)).toEqual([100, 100, 100]);
  });

  it("resets after a zero-exact race and restarts from zero", () => {
    const states = computeRaceStreakRun([HIT, HIT, MISS, HIT]);
    expect(states.map((state) => state.before)).toEqual([0, 1, 2, 0]);
    expect(states.map((state) => state.after)).toEqual([1, 2, 0, 1]);
  });

  it("resets after a missing grid", () => {
    const states = computeRaceStreakRun([HIT, HIT, NO_GRID, HIT]);
    expect(states.map((state) => state.after)).toEqual([1, 2, 0, 1]);
  });

  it("cascades when an earlier race changes", () => {
    const before = computeRaceStreakRun([HIT, HIT, HIT, HIT, HIT]);
    const after = computeRaceStreakRun([MISS, HIT, HIT, HIT, HIT]);

    expect(before.map((state) => state.percentage)).toEqual([
      100, 100, 100, 110, 120,
    ]);
    expect(after.map((state) => state.percentage)).toEqual([
      100, 100, 100, 100, 110,
    ]);
    // The fifth race multiplier changed because the first race now misses.
    expect(after[4]!.percentage).toBe(110);
    expect(before[4]!.percentage).toBe(120);
  });
});

describe("score → streak signal", () => {
  it("counts only exact P1/P2/P3 positions", () => {
    const score = {
      lines: [
        line("p1", "EXACT_POSITION"),
        line("p2", "OTHER_PODIUM_POSITION"),
        line("p3", "EXACT_POSITION"),
        line("pole", "WIN"),
        line("dnf", "MISS"),
      ],
    };
    expect(countExactPodiumPositions(score)).toBe(2);
    expect(raceSignalFromScore(score)).toEqual({
      kind: "SCORED",
      exactPodiumPositions: 2,
    });
  });

  it("treats an absent score as no grid and a cancelled GP explicitly", () => {
    expect(countExactPodiumPositions(null)).toBe(0);
    expect(raceSignalFromScore(null)).toEqual({ kind: "NO_GRID" });
    expect(raceSignalFromScore(null, { cancelled: true })).toEqual({
      kind: "CANCELLED",
    });
  });

  it("never counts a non-podium bet as an exact position", () => {
    const score = {
      lines: [
        line("pole", "EXACT_POSITION"),
        line("fastest_lap", "EXACT_POSITION"),
        line("dnf", "EXACT_POSITION"),
      ],
    };
    expect(countExactPodiumPositions(score)).toBe(0);
    expect(raceSignalFromScore(score)).toEqual({
      kind: "SCORED",
      exactPodiumPositions: 0,
    });
  });
});
