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
  it("requires a full top 3 in qualifying", () => {
    expect(missingRequiredBets("QUALIFYING", {})).toEqual(["p1", "p2", "p3"]);
    expect(missingRequiredBets("QUALIFYING", { p1: "a", p3: "c" })).toEqual([
      "p2",
    ]);
    expect(
      missingRequiredBets("QUALIFYING", { p1: "a", p2: "b", p3: "c" }),
    ).toEqual([]);
  });

  it("requires the whole top 10 in a race or a sprint", () => {
    expect(missingRequiredBets("RACE", {})).toEqual([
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
    ]);
    expect(missingRequiredBets("SPRINT", { p1: "a", p2: "b", p3: "c" })).toEqual(
      ["p4", "p5", "p6", "p7", "p8", "p9", "p10"],
    );
  });

  it("never requires the optional fact bets", () => {
    const top10 = Object.fromEntries(
      Array.from({ length: 10 }, (_, index) => [`p${index + 1}`, `d${index}`]),
    );
    expect(missingRequiredBets("RACE", top10)).toEqual([]);
  });
});
