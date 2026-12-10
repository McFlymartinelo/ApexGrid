import { describe, expect, it } from "vitest";

import {
  hasAnyPaddockPick,
  validatePaddockWrite,
  type PaddockDraft,
} from "@/lib/paddock-write";

const LOCK = new Date("2026-03-08T14:00:00Z");
const BEFORE = new Date("2026-03-08T13:00:00Z");

function picks(overrides: Partial<PaddockDraft> = {}): PaddockDraft {
  return {
    duelDriverExternalId: null,
    safetyCarDeployed: null,
    dnfBucket: null,
    ...overrides,
  };
}

function validate(overrides: {
  sessionType?: "RACE" | "QUALIFYING" | "SPRINT";
  status?: "OPEN" | "LOCKED" | "PROVISIONAL" | "FINAL";
  now?: Date;
  oddsPublished?: boolean;
  duel?: readonly string[] | null;
  picks?: PaddockDraft;
} = {}) {
  return validatePaddockWrite({
    sessionType: overrides.sessionType ?? "RACE",
    timing: { status: overrides.status ?? "OPEN", lockAtUtc: LOCK },
    oddsPublished: overrides.oddsPublished ?? true,
    duelDriverExternalIds:
      overrides.duel === undefined ? ["LEC", "VER"] : overrides.duel,
    picks: overrides.picks ?? picks(),
    now: overrides.now ?? BEFORE,
  });
}

describe("validatePaddockWrite", () => {
  it("accepts a clear before lock, with all questions optional", () => {
    expect(validate()).toEqual({ ok: true, picks: picks() });
    expect(
      validate({
        picks: picks({
          duelDriverExternalId: "LEC",
          safetyCarDeployed: true,
          dnfBucket: "2_3",
        }),
      }),
    ).toMatchObject({ ok: true });
  });

  it("rejects a write at or after lock, or outside OPEN", () => {
    expect(validate({ now: LOCK })).toMatchObject({
      ok: false,
      reason: "LOCK_TIME_REACHED",
    });
    expect(validate({ status: "LOCKED" })).toMatchObject({
      ok: false,
      reason: "STATUS_NOT_OPEN",
    });
  });

  it("only applies to RACE with published odds", () => {
    expect(validate({ sessionType: "QUALIFYING" })).toMatchObject({
      ok: false,
      reason: "NOT_RACE",
    });
    expect(validate({ oddsPublished: false })).toMatchObject({
      ok: false,
      reason: "ODDS_NOT_PUBLISHED",
    });
  });

  it("requires the duel pick to belong to the duel", () => {
    expect(
      validate({
        duel: null,
        picks: picks({ duelDriverExternalId: "LEC" }),
      }),
    ).toMatchObject({ ok: false, reason: "NO_DUEL" });

    expect(
      validate({
        duel: ["LEC", "VER"],
        picks: picks({ duelDriverExternalId: "HAM" }),
      }),
    ).toMatchObject({ ok: false, reason: "INVALID_DUEL_DRIVER" });
  });
});

describe("hasAnyPaddockPick", () => {
  it("detects whether a row is worth storing", () => {
    expect(hasAnyPaddockPick(picks())).toBe(false);
    expect(hasAnyPaddockPick(picks({ safetyCarDeployed: false }))).toBe(true);
    expect(hasAnyPaddockPick(picks({ dnfBucket: "0_1" }))).toBe(true);
    expect(hasAnyPaddockPick(picks({ duelDriverExternalId: "LEC" }))).toBe(
      true,
    );
  });
});
