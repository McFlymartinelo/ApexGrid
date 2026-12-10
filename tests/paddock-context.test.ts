import { describe, expect, it } from "vitest";

import {
  buildOfficialSessionResult,
  type NormalizedResultRow,
} from "@/lib/classification";
import {
  buildPaddockSessionContext,
  paddockScoringInputForUser,
  type PaddockPickRow,
} from "@/lib/paddock-context";

function row(
  driverExternalId: string,
  position: number | null,
  status: string,
  lapsCompleted: number | null,
): NormalizedResultRow {
  return { driverExternalId, position, status, fastestLapRank: null, lapsCompleted };
}

const race = buildOfficialSessionResult({
  sessionType: "RACE",
  poleDriverExternalId: "LEC",
  rows: [
    row("LEC", 1, "Finished", 57),
    row("VER", 2, "Finished", 57),
    row("STR", null, "Retired", 12),
    row("GAS", null, "Retired", 12),
  ],
});

const PICKS: PaddockPickRow[] = [
  {
    userId: "u1",
    duelDriverExternalId: "LEC",
    safetyCarDeployed: true,
    dnfBucket: "2_3",
  },
  {
    userId: "u2",
    duelDriverExternalId: "VER",
    safetyCarDeployed: true,
    dnfBucket: "4_PLUS",
  },
  {
    userId: "u3",
    duelDriverExternalId: "LEC",
    safetyCarDeployed: null,
    dnfBucket: null,
  },
];

function context(overrides: {
  events?: { safetyCarDeployed: boolean | null } | null;
  duel?: { driverAExternalId: string; driverBExternalId: string } | null;
} = {}) {
  return buildPaddockSessionContext({
    duel:
      overrides.duel === undefined
        ? { driverAExternalId: "LEC", driverBExternalId: "VER" }
        : overrides.duel,
    picks: PICKS,
    official: race,
    events:
      overrides.events === undefined
        ? { safetyCarDeployed: true }
        : overrides.events,
  });
}

describe("buildPaddockSessionContext", () => {
  it("resolves the duel, the Safety Car and the DNF bucket", () => {
    const built = context();

    expect(built.duel).toEqual({
      status: "WINNER",
      winnerDriverExternalId: "LEC",
    });
    expect(built.safetyCar).toEqual({ status: "RESOLVED", deployed: true });
    expect(built.dnfBucket).toEqual({
      status: "RESOLVED",
      bucket: "2_3",
      count: 2,
    });
  });

  it("computes global shares per question", () => {
    const built = context();
    const u1 = paddockScoringInputForUser(built, "u1");
    expect(u1.picks).toEqual({
      duelDriverExternalId: "LEC",
      safetyCarDeployed: true,
      dnfBucket: "2_3",
    });
    expect(u1.sharesPct).toEqual({ duel: 67, safetyCar: 100, dnfBucket: 50 });

    const u2 = paddockScoringInputForUser(built, "u2");
    expect(u2.sharesPct).toEqual({ duel: 33, safetyCar: 100, dnfBucket: 50 });

    const u3 = paddockScoringInputForUser(built, "u3");
    expect(u3.sharesPct).toEqual({
      duel: 67,
      safetyCar: null,
      dnfBucket: null,
    });
  });

  it("gives a player without a Paddock row three empty answers", () => {
    const built = context();
    const unknown = paddockScoringInputForUser(built, "u4");

    expect(unknown.picks).toEqual({
      duelDriverExternalId: null,
      safetyCarDeployed: null,
      dnfBucket: null,
    });
    expect(unknown.sharesPct).toEqual({
      duel: null,
      safetyCar: null,
      dnfBucket: null,
    });
  });

  it("keeps the Safety Car pending while events are unresolved", () => {
    expect(context({ events: null }).safetyCar).toEqual({ status: "PENDING" });
    expect(
      context({ events: { safetyCarDeployed: null } }).safetyCar,
    ).toEqual({ status: "PENDING" });
  });

  it("keeps the duel pending when the session has no duel yet", () => {
    expect(context({ duel: null }).duel).toEqual({ status: "PENDING" });
  });
});
