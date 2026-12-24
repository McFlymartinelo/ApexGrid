import { describe, expect, it } from "vitest";

import {
  ODDS_MAX,
  ODDS_MAX_CENTS,
  ODDS_MIN,
  ODDS_MIN_CENTS,
  SCORING_CONSTANTS,
  SESSION_BETS,
  SESSION_TYPES,
  isBetAvailable,
} from "@/lib/domain";

describe("session × bet matrix (§2.2)", () => {
  it("exposes the four session types", () => {
    expect(SESSION_TYPES).toEqual([
      "SPRINT_QUALIFYING",
      "QUALIFYING",
      "SPRINT",
      "RACE",
    ]);
  });

  it("only offers the top 3 during both qualifyings", () => {
    expect(SESSION_BETS.SPRINT_QUALIFYING).toEqual(["p1", "p2", "p3"]);
    expect(SESSION_BETS.QUALIFYING).toEqual(["p1", "p2", "p3"]);
    expect(isBetAvailable("QUALIFYING", "pole")).toBe(false);
    expect(isBetAvailable("QUALIFYING", "dnf")).toBe(false);
  });

  it("offers the top 10, pole and DNF but no fastest lap in a sprint", () => {
    expect(SESSION_BETS.SPRINT).toEqual([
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
    expect(isBetAvailable("SPRINT", "fastest_lap")).toBe(false);
  });

  it("offers every bet during the race", () => {
    expect(SESSION_BETS.RACE).toEqual([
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
      "fastest_lap",
      "dnf",
    ]);
  });
});

describe("scoring constants (§4)", () => {
  it("matches the frozen bases", () => {
    expect(SCORING_CONSTANTS).toEqual({
      BASE_PODIUM_POINTS: 25,
      BASE_TOP10_POINTS: 15,
      BASE_POLE_POINTS: 15,
      BASE_FASTEST_LAP_POINTS: 15,
      BASE_DNF_POINTS: 20,
    });
  });
});

describe("odds bounds (§2.3)", () => {
  it("uses 1.25 – 15.00 both in decimal and in cents", () => {
    expect(ODDS_MIN).toBe(1.25);
    expect(ODDS_MAX).toBe(15);
    expect(ODDS_MIN * 100).toBe(ODDS_MIN_CENTS);
    expect(ODDS_MAX * 100).toBe(ODDS_MAX_CENTS);
  });
});
