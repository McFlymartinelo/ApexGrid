import { describe, expect, it } from "vitest";

import {
  EMPTY_PICKS,
  countPickedBets,
  findPodiumSlot,
  hasCompletePodium,
  selectDriverForBet,
  selectPodiumDriver,
  type DraftPicks,
} from "@/lib/grid-picks";

const PICKS: DraftPicks = {
  ...EMPTY_PICKS,
  p1: "LEC",
  p2: "VER",
  p3: "NOR",
  pole: "LEC",
  fastest_lap: "NOR",
  dnf: "STR",
};

describe("selectPodiumDriver (§9)", () => {
  it("swaps two occupied positions", () => {
    const next = selectPodiumDriver(PICKS, "p1", "VER");
    expect(next).toMatchObject({ p1: "VER", p2: "LEC", p3: "NOR" });
    expect(new Set([next.p1, next.p2, next.p3]).size).toBe(3);
  });

  it("empties the original slot when it was empty", () => {
    const picks: DraftPicks = { ...EMPTY_PICKS, p1: "LEC", p2: "VER" };
    const next = selectPodiumDriver(picks, "p3", "VER");

    expect(next).toMatchObject({ p1: "LEC", p2: null, p3: "VER" });
    expect(new Set([next.p1, next.p2, next.p3]).size).toBe(3);
    expect(next.p2).toBeNull();
  });

  it("never duplicates a driver", () => {
    const next = selectPodiumDriver(PICKS, "p2", "NOR");
    expect(next).toMatchObject({ p1: "LEC", p2: "NOR", p3: "VER" });
    expect(new Set([next.p1, next.p2, next.p3]).size).toBe(3);
  });

  it("is a no-op when the driver is already in the slot", () => {
    const next = selectPodiumDriver(PICKS, "p1", "LEC");
    expect(next).toEqual(PICKS);
    expect(next).not.toBe(PICKS);
  });

  it("sets a free driver without touching the others", () => {
    const next = selectPodiumDriver(PICKS, "p3", "HAM");
    expect(next).toMatchObject({ p1: "LEC", p2: "VER", p3: "HAM" });
  });

  it("does not mutate its input", () => {
    const snapshot = { ...PICKS };
    selectPodiumDriver(PICKS, "p1", "NOR");
    expect(PICKS).toEqual(snapshot);
  });
});

describe("selectDriverForBet", () => {
  it("assigns pole, fastest lap and DNF directly", () => {
    expect(selectDriverForBet(PICKS, "pole", "VER").pole).toBe("VER");
    expect(selectDriverForBet(PICKS, "fastest_lap", "LEC").fastest_lap).toBe(
      "LEC",
    );
    expect(selectDriverForBet(PICKS, "dnf", "BOR").dnf).toBe("BOR");
  });

  it("delegates podium slots to the swap logic", () => {
    const next = selectDriverForBet(PICKS, "p1", "NOR");
    expect(next).toMatchObject({ p1: "NOR", p2: "VER", p3: "LEC" });
  });

  it("allows the same driver on pole and on the podium", () => {
    const next = selectDriverForBet(PICKS, "pole", "LEC");
    expect(next.pole).toBe("LEC");
    expect(next.p1).toBe("LEC");
  });
});

describe("helpers", () => {
  it("finds the podium slot of a driver", () => {
    expect(findPodiumSlot(PICKS, "VER")).toBe("p2");
    expect(findPodiumSlot(PICKS, "HAM")).toBeNull();
  });

  it("detects a complete, distinct podium", () => {
    expect(hasCompletePodium(PICKS)).toBe(true);
    expect(hasCompletePodium({ ...PICKS, p3: null })).toBe(false);
    expect(hasCompletePodium({ ...PICKS, p3: "LEC" })).toBe(false);
  });

  it("counts picked bets", () => {
    expect(countPickedBets(PICKS, ["p1", "p2", "p3", "pole"])).toBe(4);
    expect(countPickedBets(EMPTY_PICKS, ["p1", "p2", "p3"])).toBe(0);
  });
});
