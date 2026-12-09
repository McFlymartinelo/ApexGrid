import { describe, expect, it } from "vitest";

import {
  invalidBetsForSession,
  missingRequiredBets,
  type PartialPicks,
} from "@/lib/domain";

describe("invalidBetsForSession (§2.2)", () => {
  const allPicks: PartialPicks = {
    p1: "a",
    p2: "b",
    p3: "c",
    pole: "d",
    fastest_lap: "e",
    dnf: "f",
  };

  it("rejects pole, fastest lap and DNF in qualifying", () => {
    expect(invalidBetsForSession("QUALIFYING", allPicks)).toEqual([
      "pole",
      "fastest_lap",
      "dnf",
    ]);
  });

  it("accepts only the top 3 in qualifying", () => {
    expect(
      invalidBetsForSession("QUALIFYING", { p1: "a", p2: "b", p3: "c" }),
    ).toEqual([]);
  });

  it("rejects fastest lap in a sprint but allows pole and DNF", () => {
    expect(
      invalidBetsForSession("SPRINT", {
        p1: "a",
        p2: "b",
        p3: "c",
        pole: "d",
        dnf: "f",
      }),
    ).toEqual([]);
    expect(
      invalidBetsForSession("SPRINT", { fastest_lap: "e" }),
    ).toEqual(["fastest_lap"]);
  });

  it("accepts every bet in a race", () => {
    expect(invalidBetsForSession("RACE", allPicks)).toEqual([]);
  });

  it("ignores null and undefined fields", () => {
    expect(
      invalidBetsForSession("QUALIFYING", {
        pole: null,
        fastest_lap: undefined,
        dnf: null,
      }),
    ).toEqual([]);
  });
});

describe("missingRequiredBets", () => {
  it("requires a full top 3", () => {
    expect(missingRequiredBets({})).toEqual(["p1", "p2", "p3"]);
    expect(missingRequiredBets({ p1: "a", p3: "c" })).toEqual(["p2"]);
    expect(missingRequiredBets({ p1: "a", p2: "b", p3: "c" })).toEqual([]);
  });

  it("never requires the optional bets", () => {
    expect(missingRequiredBets({ p1: "a", p2: "b", p3: "c" })).toEqual([]);
  });
});
