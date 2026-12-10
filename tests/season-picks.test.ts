import { describe, expect, it } from "vitest";

import {
  SEASON_PICK_POINTS,
  areSeasonPicksOpen,
  seasonPickPoints,
  seasonPickState,
  validateSeasonPickChoice,
} from "../src/lib/season-picks";

const firstGp = new Date("2026-03-15T04:00:00Z");

describe("season picks lock", () => {
  it("is open before the first Grand Prix and closed from its start", () => {
    expect(areSeasonPicksOpen(firstGp, new Date("2026-03-14T00:00:00Z"))).toBe(true);
    expect(areSeasonPicksOpen(firstGp, firstGp)).toBe(false);
    expect(areSeasonPicksOpen(firstGp, new Date("2026-12-01T00:00:00Z"))).toBe(false);
  });

  it("stays open when the calendar has no Grand Prix yet", () => {
    expect(areSeasonPicksOpen(null, new Date())).toBe(true);
  });
});

describe("season pick validation", () => {
  it("accepts only an allowed choice", () => {
    expect(validateSeasonPickChoice("norris", ["norris", "piastri"])).toEqual({
      ok: true,
      value: "norris",
    });
    expect(validateSeasonPickChoice("alonso", ["norris"])).toEqual({
      ok: false,
      error: "INVALID_CHOICE",
    });
  });
});

describe("season pick state and points", () => {
  const undecided = { driverExternalId: null, constructorName: null };
  const decided = { driverExternalId: "norris", constructorName: "McLaren" };

  it("reports OPEN/LOCKED until the championship is decided", () => {
    const base = { kind: "DRIVER_CHAMPION", choice: "norris", champions: undecided } as const;
    expect(seasonPickState({ ...base, open: true })).toBe("OPEN");
    expect(seasonPickState({ ...base, open: false })).toBe("LOCKED");
  });

  it("awards bonus points only for the right champion", () => {
    const won = seasonPickState({
      kind: "DRIVER_CHAMPION",
      choice: "norris",
      open: false,
      champions: decided,
    });
    const lost = seasonPickState({
      kind: "CONSTRUCTOR_CHAMPION",
      choice: "Ferrari",
      open: false,
      champions: decided,
    });
    expect(won).toBe("WON");
    expect(lost).toBe("LOST");
    expect(seasonPickPoints(won, "DRIVER_CHAMPION")).toBe(SEASON_PICK_POINTS.DRIVER_CHAMPION);
    expect(seasonPickPoints(lost, "CONSTRUCTOR_CHAMPION")).toBe(0);
  });
});
