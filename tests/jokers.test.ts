import { describe, expect, it } from "vitest";

import {
  buildJokerView,
  evaluateJokerActivation,
  evaluateJokerDeactivation,
  isJokerAllowedForSession,
  type JokerType,
} from "@/lib/jokers";

const LOCK = new Date("2026-06-06T14:00:00.000Z");
const BEFORE = new Date(LOCK.getTime() - 60_000);
const AT = new Date(LOCK.getTime());
const AFTER = new Date(LOCK.getTime() + 60_000);

function activation(overrides: {
  jokerType?: JokerType;
  sessionType?: "SPRINT_QUALIFYING" | "QUALIFYING" | "SPRINT" | "RACE";
  status?: "OPEN" | "LOCKED" | "PROVISIONAL" | "FINAL";
  now?: Date;
  hasPrediction?: boolean;
  usedOnSessionId?: string | null;
  otherJokerOnSession?: boolean;
}) {
  return evaluateJokerActivation({
    jokerType: overrides.jokerType ?? "DRS_DOUBLE",
    sessionType: overrides.sessionType ?? "RACE",
    status: overrides.status ?? "OPEN",
    lockAtUtc: LOCK,
    now: overrides.now ?? BEFORE,
    hasPrediction: overrides.hasPrediction ?? true,
    usedOnSessionId: overrides.usedOnSessionId ?? null,
    otherJokerOnSession: overrides.otherJokerOnSession ?? false,
  });
}

describe("joker matrix (§1.2)", () => {
  it("allows DRS on qualifying, sprint and race", () => {
    for (const type of ["SPRINT_QUALIFYING", "QUALIFYING", "SPRINT", "RACE"] as const) {
      expect(isJokerAllowedForSession("DRS_DOUBLE", type)).toBe(true);
    }
  });

  it("allows the shield on sprint and race only", () => {
    expect(isJokerAllowedForSession("SUPER_SOFT_DNF_SHIELD", "QUALIFYING")).toBe(
      false,
    );
    expect(isJokerAllowedForSession("SUPER_SOFT_DNF_SHIELD", "SPRINT")).toBe(
      true,
    );
    expect(isJokerAllowedForSession("SUPER_SOFT_DNF_SHIELD", "RACE")).toBe(true);
  });

  it("allows the late swap on the race only", () => {
    expect(isJokerAllowedForSession("UNDERCUT_LATE_SWAP", "QUALIFYING")).toBe(
      false,
    );
    expect(isJokerAllowedForSession("UNDERCUT_LATE_SWAP", "SPRINT")).toBe(false);
    expect(isJokerAllowedForSession("UNDERCUT_LATE_SWAP", "RACE")).toBe(true);
  });
});

describe("evaluateJokerActivation (§3.1)", () => {
  it("activates a valid unused joker with a grid, before the lock", () => {
    expect(activation({})).toEqual({ ok: true });
  });

  it("refuses activation at exactly lock_at_utc and after", () => {
    expect(activation({ now: AT })).toEqual({
      ok: false,
      error: "WINDOW_CLOSED",
    });
    expect(activation({ now: AFTER })).toEqual({
      ok: false,
      error: "WINDOW_CLOSED",
    });
  });

  it("refuses activation when the stored status is no longer OPEN", () => {
    expect(activation({ status: "LOCKED" })).toEqual({
      ok: false,
      error: "WINDOW_CLOSED",
    });
    expect(activation({ status: "PROVISIONAL" })).toEqual({
      ok: false,
      error: "WINDOW_CLOSED",
    });
  });

  it("refuses a joker already consumed this season", () => {
    expect(activation({ usedOnSessionId: "other-session" })).toEqual({
      ok: false,
      error: "JOKER_ALREADY_USED",
    });
  });

  it("refuses a second joker on the same session", () => {
    expect(activation({ otherJokerOnSession: true })).toEqual({
      ok: false,
      error: "OTHER_JOKER_ON_SESSION",
    });
  });

  it("requires a grid before activation", () => {
    expect(activation({ hasPrediction: false })).toEqual({
      ok: false,
      error: "NO_PREDICTION",
    });
  });

  it("refuses the shield in qualifying", () => {
    expect(
      activation({
        jokerType: "SUPER_SOFT_DNF_SHIELD",
        sessionType: "QUALIFYING",
      }),
    ).toEqual({ ok: false, error: "INVALID_SESSION_TYPE" });
  });
});

describe("evaluateJokerDeactivation (§3.1)", () => {
  it("cancels an active joker while the session is still OPEN", () => {
    expect(
      evaluateJokerDeactivation({
        usedOnSessionId: "s1",
        sessionId: "s1",
        status: "OPEN",
        lockAtUtc: LOCK,
        now: BEFORE,
      }),
    ).toEqual({ ok: true });
  });

  it("refuses cancellation at exactly lock_at_utc", () => {
    expect(
      evaluateJokerDeactivation({
        usedOnSessionId: "s1",
        sessionId: "s1",
        status: "OPEN",
        lockAtUtc: LOCK,
        now: AT,
      }),
    ).toEqual({ ok: false, error: "NOT_CANCELABLE" });
  });

  it("refuses cancellation when the joker is not on this session", () => {
    expect(
      evaluateJokerDeactivation({
        usedOnSessionId: "other",
        sessionId: "s1",
        status: "OPEN",
        lockAtUtc: LOCK,
        now: BEFORE,
      }),
    ).toEqual({ ok: false, error: "NOT_ACTIVE" });
  });

  it("refuses cancellation after the status left OPEN", () => {
    expect(
      evaluateJokerDeactivation({
        usedOnSessionId: "s1",
        sessionId: "s1",
        status: "LOCKED",
        lockAtUtc: LOCK,
        now: BEFORE,
      }),
    ).toEqual({ ok: false, error: "NOT_CANCELABLE" });
  });
});

describe("buildJokerView — Ma Grille state", () => {
  const base = {
    sessionId: "s1",
    sessionType: "RACE" as const,
    status: "OPEN" as const,
    lockAtUtc: LOCK,
    startsAtUtc: new Date("2026-06-07T15:00:00.000Z"),
    now: BEFORE,
    hasPrediction: true,
    otherJokerOnSession: false,
  };

  it("shows an available DRS", () => {
    expect(
      buildJokerView({
        ...base,
        type: "DRS_DOUBLE",
        usedOnSessionId: null,
      }),
    ).toMatchObject({
      state: "AVAILABLE",
      activatable: true,
      cancelable: false,
    });
  });

  it("shows the active joker as cancelable while OPEN", () => {
    expect(
      buildJokerView({
        ...base,
        type: "DRS_DOUBLE",
        usedOnSessionId: "s1",
      }),
    ).toMatchObject({
      state: "ACTIVE",
      activatable: false,
      cancelable: true,
    });
  });

  it("shows the active joker as irreversible after the lock", () => {
    expect(
      buildJokerView({
        ...base,
        type: "DRS_DOUBLE",
        usedOnSessionId: "s1",
        now: AT,
      }),
    ).toMatchObject({
      state: "ACTIVE",
      activatable: false,
      cancelable: false,
      reason: "NOT_CANCELABLE",
    });
  });

  it("shows a joker already used on another session", () => {
    expect(
      buildJokerView({
        ...base,
        type: "SUPER_SOFT_DNF_SHIELD",
        usedOnSessionId: "s0",
      }),
    ).toMatchObject({
      state: "USED",
      activatable: false,
      reason: "JOKER_ALREADY_USED",
    });
  });

  it("shows the late swap as waiting for the lock", () => {
    expect(
      buildJokerView({
        ...base,
        type: "UNDERCUT_LATE_SWAP",
        usedOnSessionId: null,
      }),
    ).toMatchObject({
      state: "WAITING_LOCK",
      allowedHere: true,
      activatable: false,
    });
  });

  it("opens the late swap between lock and start − 5 min", () => {
    const view = buildJokerView({
      ...base,
      type: "UNDERCUT_LATE_SWAP",
      status: "LOCKED",
      usedOnSessionId: null,
      now: new Date("2026-06-07T14:54:00.000Z"),
    });
    expect(view).toMatchObject({
      state: "AVAILABLE",
      lateSwapOpen: true,
      activatable: false,
      cancelable: false,
    });
  });

  it("closes the late swap exactly after start − 5 min", () => {
    const view = buildJokerView({
      ...base,
      type: "UNDERCUT_LATE_SWAP",
      status: "LOCKED",
      usedOnSessionId: null,
      now: new Date("2026-06-07T14:55:00.001Z"),
    });
    expect(view).toMatchObject({
      state: "WINDOW_CLOSED",
      lateSwapOpen: false,
    });
  });

  it("shows another active joker on the session", () => {
    expect(
      buildJokerView({
        ...base,
        type: "SUPER_SOFT_DNF_SHIELD",
        usedOnSessionId: null,
        otherJokerOnSession: true,
      }),
    ).toMatchObject({
      state: "OTHER_ACTIVE",
      activatable: false,
      reason: "OTHER_JOKER_ON_SESSION",
    });
  });

  it("asks for a grid before activation", () => {
    expect(
      buildJokerView({
        ...base,
        type: "DRS_DOUBLE",
        usedOnSessionId: null,
        hasPrediction: false,
      }),
    ).toMatchObject({
      state: "NO_PREDICTION",
      activatable: false,
    });
  });

  it("marks the shield as unavailable in qualifying", () => {
    expect(
      buildJokerView({
        ...base,
        sessionType: "QUALIFYING",
        type: "SUPER_SOFT_DNF_SHIELD",
        usedOnSessionId: null,
      }),
    ).toMatchObject({
      state: "NOT_ALLOWED",
      allowedHere: false,
      activatable: false,
    });
  });
});
