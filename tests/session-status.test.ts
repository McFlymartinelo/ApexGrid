import { describe, expect, it } from "vitest";

import {
  SWAP_CLOSE_BEFORE_START_MIN,
  arePredictionsRevealed,
  checkPredictionWrite,
  computeRevealAtUtc,
  getEffectiveStatus,
  isPredictionWindowOpen,
  isStatusAtLeast,
  lockCountdownMs,
  type SessionTiming,
} from "@/lib/session-status";

const LOCK = new Date("2026-09-06T14:00:00.000Z");
const BEFORE = new Date(LOCK.getTime() - 1);
const AT = new Date(LOCK.getTime());
const AFTER = new Date(LOCK.getTime() + 1);

function session(
  status: SessionTiming["status"],
  lockAtUtc = LOCK,
): SessionTiming {
  return { status, lockAtUtc };
}

describe("getEffectiveStatus (§4)", () => {
  it("locks an OPEN session exactly at lock_at_utc", () => {
    expect(getEffectiveStatus(session("OPEN"), BEFORE)).toBe("OPEN");
    expect(getEffectiveStatus(session("OPEN"), AT)).toBe("LOCKED");
    expect(getEffectiveStatus(session("OPEN"), AFTER)).toBe("LOCKED");
  });

  it("never regresses a status already observed by the worker", () => {
    expect(getEffectiveStatus(session("LOCKED"), BEFORE)).toBe("LOCKED");
    expect(getEffectiveStatus(session("PROVISIONAL"), BEFORE)).toBe("PROVISIONAL");
    expect(getEffectiveStatus(session("FINAL"), BEFORE)).toBe("FINAL");
  });

  it("treats the worker being late as LOCKED", () => {
    const lateWorker = session("OPEN", new Date("2026-09-06T10:00:00.000Z"));
    const now = new Date("2026-09-06T12:00:00.000Z");
    expect(getEffectiveStatus(lateWorker, now)).toBe("LOCKED");
  });

  it("rejects invalid dates loudly", () => {
    expect(() => getEffectiveStatus(session("OPEN", new Date("nope")), AT)).toThrow(
      /Invalid/,
    );
  });
});

describe("prediction window", () => {
  it("is open only before the lock time", () => {
    expect(isPredictionWindowOpen(session("OPEN"), BEFORE)).toBe(true);
    expect(isPredictionWindowOpen(session("OPEN"), AT)).toBe(false);
    expect(isPredictionWindowOpen(session("LOCKED"), BEFORE)).toBe(false);
  });

  it("reveals at reveal_at_utc, regardless of the stored status", () => {
    const reveal = { revealAtUtc: LOCK };
    expect(arePredictionsRevealed(reveal, BEFORE)).toBe(false);
    expect(arePredictionsRevealed(reveal, AT)).toBe(true);
    expect(arePredictionsRevealed(reveal, AFTER)).toBe(true);
  });

  it("computes the remaining time, clamped at zero", () => {
    expect(lockCountdownMs(session("OPEN"), BEFORE)).toBe(1);
    expect(lockCountdownMs(session("OPEN"), AT)).toBe(0);
    expect(lockCountdownMs(session("OPEN"), AFTER)).toBe(0);
  });
});

describe("computeRevealAtUtc (§1.3)", () => {
  const lock = new Date("2026-09-05T12:00:00.000Z");
  const start = new Date("2026-09-06T13:00:00.000Z");

  it("reveals qualifying and sprint at lock time", () => {
    expect(
      computeRevealAtUtc({ type: "QUALIFYING", startsAtUtc: start, lockAtUtc: lock }),
    ).toEqual(lock);
    expect(
      computeRevealAtUtc({ type: "SPRINT", startsAtUtc: start, lockAtUtc: lock }),
    ).toEqual(lock);
  });

  it("reveals the race 5 minutes before the start", () => {
    const reveal = computeRevealAtUtc({
      type: "RACE",
      startsAtUtc: start,
      lockAtUtc: lock,
    });
    expect(reveal.toISOString()).toBe("2026-09-06T12:55:00.000Z");
    expect(SWAP_CLOSE_BEFORE_START_MIN).toBe(5);
  });

  it("never reveals before the lock nor after the start", () => {
    const lateLock = new Date("2026-09-06T12:58:00.000Z");
    expect(
      computeRevealAtUtc({
        type: "RACE",
        startsAtUtc: start,
        lockAtUtc: lateLock,
      }),
    ).toEqual(lateLock);
  });
});

describe("checkPredictionWrite (§4)", () => {
  it("allows a write strictly before the lock when the session is OPEN", () => {
    expect(checkPredictionWrite(session("OPEN"), BEFORE)).toEqual({
      writable: true,
      effectiveStatus: "OPEN",
    });
  });

  it("rejects a write exactly at lock_at_utc", () => {
    expect(checkPredictionWrite(session("OPEN"), AT)).toEqual({
      writable: false,
      reason: "LOCK_TIME_REACHED",
      effectiveStatus: "LOCKED",
    });
  });

  it("rejects a write when the worker is late", () => {
    const lateWorker = session("OPEN", new Date("2026-09-06T10:00:00.000Z"));
    const now = new Date("2026-09-06T12:00:00.000Z");
    expect(checkPredictionWrite(lateWorker, now)).toMatchObject({
      writable: false,
      reason: "LOCK_TIME_REACHED",
    });
  });

  it.each(["LOCKED", "PROVISIONAL", "FINAL"] as const)(
    "rejects writes when the stored status is %s, even before the lock",
    (status) => {
      expect(checkPredictionWrite(session(status), BEFORE)).toMatchObject({
        writable: false,
        reason: "STATUS_NOT_OPEN",
        effectiveStatus: status,
      });
    },
  );
});

describe("isStatusAtLeast", () => {
  it("orders the lifecycle", () => {
    expect(isStatusAtLeast("OPEN", "OPEN")).toBe(true);
    expect(isStatusAtLeast("LOCKED", "OPEN")).toBe(true);
    expect(isStatusAtLeast("LIVE", "LOCKED")).toBe(true);
    expect(isStatusAtLeast("PROVISIONAL", "LIVE")).toBe(true);
    expect(isStatusAtLeast("FINAL", "PROVISIONAL")).toBe(true);
    expect(isStatusAtLeast("LOCKED", "LIVE")).toBe(false);
    expect(isStatusAtLeast("LIVE", "PROVISIONAL")).toBe(false);
    expect(isStatusAtLeast("OPEN", "FINAL")).toBe(false);
  });
});

describe("LIVE derivation (V2 Lot C)", () => {
  const start = new Date("2026-09-06T13:00:00.000Z");
  const end = new Date("2026-09-06T15:00:00.000Z");

  function liveTiming(
    status: SessionTiming["status"],
    liveEnabled = true,
  ): SessionTiming {
    return {
      status,
      lockAtUtc: LOCK,
      startsAtUtc: start,
      endsAtUtc: end,
      liveEnabled,
    };
  }

  it("derives LIVE inside [start, end + margin] when enabled", () => {
    expect(getEffectiveStatus(liveTiming("LOCKED"), start)).toBe("LIVE");
    expect(
      getEffectiveStatus(
        liveTiming("LOCKED"),
        new Date(end.getTime() + 10 * 60_000),
      ),
    ).toBe("LIVE");
  });

  it("does not derive LIVE before the start or after the margin", () => {
    expect(
      getEffectiveStatus(
        liveTiming("LOCKED"),
        new Date(start.getTime() - 1),
      ),
    ).toBe("LOCKED");
    expect(
      getEffectiveStatus(
        liveTiming("LOCKED"),
        new Date(end.getTime() + 11 * 60_000),
      ),
    ).toBe("LOCKED");
  });

  it("stays PROVISIONAL/FINAL regardless of the live window", () => {
    expect(getEffectiveStatus(liveTiming("PROVISIONAL"), start)).toBe(
      "PROVISIONAL",
    );
    expect(getEffectiveStatus(liveTiming("FINAL"), start)).toBe("FINAL");
  });

  it("does not claim a live feed when the feature is disabled", () => {
    expect(
      getEffectiveStatus(liveTiming("LOCKED", false), start),
    ).toBe("LOCKED");
  });

  it("falls back to PROVISIONAL for a stale stored LIVE", () => {
    expect(getEffectiveStatus(session("LIVE"), BEFORE)).toBe("PROVISIONAL");
    expect(
      getEffectiveStatus(
        liveTiming("LIVE"),
        new Date(end.getTime() + 11 * 60_000),
      ),
    ).toBe("PROVISIONAL");
  });

  it("refuses writes during a live session", () => {
    expect(checkPredictionWrite(liveTiming("LOCKED"), start)).toMatchObject({
      writable: false,
      reason: "STATUS_NOT_OPEN",
      effectiveStatus: "LIVE",
    });
  });
});
