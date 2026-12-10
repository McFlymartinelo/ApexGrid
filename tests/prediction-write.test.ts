import { describe, expect, it } from "vitest";

import type { SessionType } from "@/lib/domain";
import { EMPTY_PICKS, type DraftPicks } from "@/lib/grid-picks";
import { validatePredictionWrite } from "@/lib/prediction-write";
import type { SessionStatus } from "@/lib/domain";

const NOW = new Date("2026-09-06T12:00:00.000Z");
const LOCK = new Date("2026-09-06T14:00:00.000Z");

const DRIVER_IDS = [
  "LEC",
  "VER",
  "NOR",
  "HAM",
  "RUS",
  "ALO",
  "GAS",
  "OCO",
  "STR",
  "TSU",
] as const;

const PICKS: DraftPicks = {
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
  pole: "LEC",
  fastest_lap: "NOR",
  dnf: "STR",
};

function validate(options?: {
  sessionType?: SessionType;
  status?: SessionStatus;
  now?: Date;
  lockAtUtc?: Date;
  picks?: DraftPicks;
  oddsPublished?: boolean;
  allowedDriverIds?: ReadonlySet<string>;
  oddsDriverIds?: ReadonlySet<string>;
}) {
  return validatePredictionWrite({
    sessionType: options?.sessionType ?? "RACE",
    timing: {
      status: options?.status ?? "OPEN",
      lockAtUtc: options?.lockAtUtc ?? LOCK,
    },
    picks: options?.picks ?? PICKS,
    oddsPublished: options?.oddsPublished ?? true,
    allowedDriverIds:
      options?.allowedDriverIds ?? new Set(DRIVER_IDS),
    oddsDriverIds: options?.oddsDriverIds ?? new Set(DRIVER_IDS),
    now: options?.now ?? NOW,
  });
}

describe("validatePredictionWrite (§2.2, §4)", () => {
  it("accepts a valid grid", () => {
    expect(validate()).toEqual({ ok: true, picks: PICKS });
  });

  it("rejects exactly at the lock time", () => {
    expect(validate({ now: LOCK })).toMatchObject({
      ok: false,
      reason: "LOCK_TIME_REACHED",
      effectiveStatus: "LOCKED",
    });
  });

  it("accepts one millisecond before the lock", () => {
    expect(
      validate({ now: new Date(LOCK.getTime() - 1) }).ok,
    ).toBe(true);
  });

  it.each(["LOCKED", "PROVISIONAL", "FINAL"] as const)(
    "rejects a stored status %s even before the lock",
    (status) => {
      expect(validate({ status })).toMatchObject({
        ok: false,
        reason: "STATUS_NOT_OPEN",
        effectiveStatus: status,
      });
    },
  );

  it("rejects unpublished odds", () => {
    expect(validate({ oddsPublished: false })).toMatchObject({
      ok: false,
      reason: "ODDS_NOT_PUBLISHED",
    });
  });

  it("rejects bets that are unavailable for the session", () => {
    const result = validate({
      sessionType: "QUALIFYING",
      picks: {
        ...EMPTY_PICKS,
        p1: "LEC",
        p2: "VER",
        p3: "NOR",
        pole: "LEC",
        fastest_lap: "NOR",
        dnf: "STR",
      },
    });
    expect(result).toMatchObject({
      ok: false,
      reason: "INVALID_BETS",
      invalidBets: ["pole", "fastest_lap", "dnf"],
    });
  });

  it("accepts an empty optional bet", () => {
    expect(
      validate({
        picks: { ...PICKS, pole: null, fastest_lap: null, dnf: null },
      }).ok,
    ).toBe(true);
  });

  it("rejects an incomplete podium", () => {
    expect(
      validate({ picks: { ...PICKS, p3: null } }),
    ).toMatchObject({
      ok: false,
      reason: "MISSING_PICKS",
      missingBets: ["p3"],
    });
  });

  it("rejects a duplicate podium", () => {
    expect(
      validate({ picks: { ...PICKS, p3: "LEC" } }),
    ).toMatchObject({
      ok: false,
      reason: "DUPLICATE_PODIUM",
    });
  });

  it("rejects an unknown or inactive driver", () => {
    expect(
      validate({
        picks: { ...PICKS, dnf: "GHOST" },
        allowedDriverIds: new Set(DRIVER_IDS),
      }),
    ).toMatchObject({ ok: false, reason: "UNKNOWN_DRIVER" });
  });

  it("rejects a driver without odds", () => {
    expect(
      validate({
        picks: { ...PICKS, dnf: "STR" },
        oddsDriverIds: new Set(["LEC", "VER", "NOR"]),
      }),
    ).toMatchObject({ ok: false, reason: "MISSING_ODDS" });
  });

  it("checks the lock before the payload", () => {
    expect(
      validate({
        now: LOCK,
        sessionType: "QUALIFYING",
        picks: { ...EMPTY_PICKS, pole: "LEC" },
      }),
    ).toMatchObject({ ok: false, reason: "LOCK_TIME_REACHED" });
  });
});
