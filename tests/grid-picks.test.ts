import { describe, expect, it } from "vitest";

import {
  EMPTY_PICKS,
  countPickedBets,
  fillEmptySlots,
  findPositionSlot,
  findPodiumSlot,
  hasCompleteGrid,
  hasCompletePodium,
  nextEmptySlot,
  selectDriverForBet,
  selectDriverForBet as selectDriverForBetAlias,
  selectPodiumDriver,
  selectPositionDriver,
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

describe("Top 10 extension", () => {
  const TOP10: DraftPicks = {
    ...EMPTY_PICKS,
    p1: "LEC",
    p2: "VER",
    p3: "NOR",
    p4: "HAM",
    p5: "RUS",
    p6: "ALO",
    p7: "GAS",
    p8: "OCO",
    p9: "STR",
    p10: "TSU",
  };

  it("swaps a driver across the whole Top 10", () => {
    const next = selectPositionDriver(TOP10, "p10", "HAM");
    expect(next.p10).toBe("HAM");
    expect(next.p4).toBe("TSU");
    expect(new Set([...Object.values(next).filter(Boolean)]).size).toBe(10);
  });

  it("finds any ordered slot, not just the podium", () => {
    expect(findPositionSlot(TOP10, "HAM")).toBe("p4");
    expect(findPositionSlot(TOP10, "TSU")).toBe("p10");
    expect(findPositionSlot(TOP10, "GHOST")).toBeNull();
  });

  it("requires 10 unique slots for a race but only 3 in qualifying", () => {
    expect(hasCompleteGrid("RACE", TOP10)).toBe(true);
    expect(hasCompleteGrid("SPRINT", { ...TOP10, p10: null })).toBe(false);
    expect(hasCompleteGrid("QUALIFYING", PICKS)).toBe(true);
  });

  it("keeps the generic selector working for P4–P10", () => {
    expect(selectDriverForBetAlias(TOP10, "p6", "LEC").p6).toBe("LEC");
    expect(selectDriverForBetAlias(TOP10, "p6", "LEC").p1).toBe("ALO");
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

describe("fillEmptySlots", () => {
  const SLOTS = ["p1", "p2", "p3"] as const;

  it("fills only the empty places, in ranking order", () => {
    const picks: DraftPicks = { ...EMPTY_PICKS, p2: "VER", dnf: "STR" };
    const next = fillEmptySlots(picks, SLOTS, ["VER", "NOR", "LEC", "HAM"]);

    expect(next).toMatchObject({ p1: "NOR", p2: "VER", p3: "LEC", dnf: "STR" });
    expect(next.p4).toBeNull();
    expect(nextEmptySlot(next, SLOTS)).toBeNull();
  });

  it("leaves places empty when drivers run out", () => {
    const next = fillEmptySlots(EMPTY_PICKS, SLOTS, ["VER"]);
    expect(next).toMatchObject({ p1: "VER", p2: null, p3: null });
    expect(nextEmptySlot(next, SLOTS)).toBe("p2");
  });
});
