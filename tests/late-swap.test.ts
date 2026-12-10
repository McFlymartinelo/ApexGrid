import { describe, expect, it } from "vitest";

import {
  evaluateLateSwap,
  isLateSwapWindowOpen,
  lateSwapCloseAt,
  type LateSwapSlot,
} from "@/lib/late-swap";
import { checkPredictionWrite } from "@/lib/session-status";

const LOCK = new Date("2026-06-06T14:00:00.000Z");
const START = new Date("2026-06-07T15:00:00.000Z");
const CLOSE = lateSwapCloseAt(START);

const windowInput = {
  sessionType: "RACE" as const,
  status: "OPEN" as const,
  lockAtUtc: LOCK,
  startsAtUtc: START,
};

describe("late swap window (§3.3)", () => {
  it("closes exactly 5 minutes before the start", () => {
    expect(CLOSE.toISOString()).toBe("2026-06-07T14:55:00.000Z");
  });

  it("is closed before the lock", () => {
    expect(
      isLateSwapWindowOpen({ ...windowInput, now: new Date(LOCK.getTime() - 1) }),
    ).toBe(false);
  });

  it("opens exactly at lock_at_utc, even if the worker is late", () => {
    expect(isLateSwapWindowOpen({ ...windowInput, now: LOCK })).toBe(true);
    expect(
      isLateSwapWindowOpen({
        ...windowInput,
        status: "LOCKED",
        now: new Date(LOCK.getTime() + 60_000),
      }),
    ).toBe(true);
  });

  it("stays open up to and including start − 5 min", () => {
    expect(
      isLateSwapWindowOpen({
        ...windowInput,
        status: "LOCKED",
        now: CLOSE,
      }),
    ).toBe(true);
    expect(
      isLateSwapWindowOpen({
        ...windowInput,
        status: "LOCKED",
        now: new Date(CLOSE.getTime() + 1),
      }),
    ).toBe(false);
  });

  it("is closed once the race is PROVISIONAL or FINAL", () => {
    for (const status of ["PROVISIONAL", "FINAL"] as const) {
      expect(
        isLateSwapWindowOpen({
          ...windowInput,
          status,
          now: new Date(LOCK.getTime() + 60_000),
        }),
      ).toBe(false);
    }
  });

  it("never opens outside the race", () => {
    for (const sessionType of ["QUALIFYING", "SPRINT"] as const) {
      expect(
        isLateSwapWindowOpen({
          ...windowInput,
          sessionType,
          now: new Date(LOCK.getTime() + 60_000),
        }),
      ).toBe(false);
    }
  });
});

function evaluation(overrides: {
  status?: "OPEN" | "LOCKED" | "PROVISIONAL" | "FINAL";
  now?: Date;
  slot?: LateSwapSlot;
  oldDriverId?: string;
  newDriverId?: string;
  podiumDriverIds?: string[];
  usedOnSessionId?: string | null;
  otherJokerOnSession?: boolean;
  hasPrediction?: boolean;
  known?: string[];
  odds?: string[];
}) {
  return evaluateLateSwap({
    ...windowInput,
    status: overrides.status ?? "LOCKED",
    now: overrides.now ?? new Date(LOCK.getTime() + 60_000),
    hasPrediction: overrides.hasPrediction ?? true,
    usedOnSessionId: overrides.usedOnSessionId ?? null,
    otherJokerOnSession: overrides.otherJokerOnSession ?? false,
    oldDriverId: overrides.oldDriverId ?? "old",
    newDriverId: overrides.newDriverId ?? "new",
    podiumDriverIds: overrides.podiumDriverIds ?? ["old", "p2", "p3"],
    knownDriverIds: new Set(overrides.known ?? ["old", "p2", "p3", "new"]),
    oddsDriverIds: new Set(overrides.odds ?? ["old", "p2", "p3", "new"]),
  });
}

describe("evaluateLateSwap (§3.3)", () => {
  it("accepts a driver outside the podium", () => {
    expect(evaluation({})).toEqual({ ok: true });
  });

  it("refuses a driver already on the podium", () => {
    expect(evaluation({ newDriverId: "p2" })).toEqual({
      ok: false,
      error: "DRIVER_ALREADY_ON_PODIUM",
    });
  });

  it("refuses replacing a driver by itself", () => {
    expect(evaluation({ newDriverId: "old" })).toEqual({
      ok: false,
      error: "SAME_DRIVER",
    });
  });

  it("refuses an unknown driver or a missing odd", () => {
    expect(evaluation({ known: ["old", "p2", "p3"] })).toEqual({
      ok: false,
      error: "UNKNOWN_DRIVER",
    });
    expect(evaluation({ odds: ["old", "p2", "p3"] })).toEqual({
      ok: false,
      error: "MISSING_ODDS",
    });
  });

  it("refuses a consumed joker or a second joker on the session", () => {
    expect(evaluation({ usedOnSessionId: "other" })).toEqual({
      ok: false,
      error: "JOKER_ALREADY_USED",
    });
    expect(evaluation({ otherJokerOnSession: true })).toEqual({
      ok: false,
      error: "OTHER_JOKER_ON_SESSION",
    });
  });

  it("requires a grid and an open window", () => {
    expect(evaluation({ hasPrediction: false })).toEqual({
      ok: false,
      error: "NO_PREDICTION",
    });
    expect(
      evaluation({ now: new Date(CLOSE.getTime() + 1) }),
    ).toEqual({ ok: false, error: "WINDOW_CLOSED" });
    expect(evaluation({ now: new Date(LOCK.getTime() - 1) })).toEqual({
      ok: false,
      error: "WINDOW_CLOSED",
    });
  });
});

describe("normal save path after the lock (§3.3)", () => {
  it("keeps returning 409: the dedicated swap path is the only way in", () => {
    expect(
      checkPredictionWrite(
        { status: "OPEN", lockAtUtc: LOCK },
        new Date(LOCK.getTime()),
      ),
    ).toEqual({
      writable: false,
      reason: "LOCK_TIME_REACHED",
      effectiveStatus: "LOCKED",
    });
    expect(
      checkPredictionWrite(
        { status: "LOCKED", lockAtUtc: LOCK },
        new Date(LOCK.getTime() + 60_000),
      ),
    ).toEqual({
      writable: false,
      reason: "STATUS_NOT_OPEN",
      effectiveStatus: "LOCKED",
    });
  });
});
