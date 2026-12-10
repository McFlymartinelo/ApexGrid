import { describe, expect, it } from "vitest";

import {
  buildOfficialSessionResult,
  type NormalizedResultRow,
} from "@/lib/classification";
import {
  scorePrediction,
  type PaddockScoringInput,
  type PredictionPicks,
  type ScoreBreakdownLine,
  type SessionScoreBreakdown,
} from "@/lib/scoring";

const EMPTY_PICKS: PredictionPicks = {
  p1: null,
  p2: null,
  p3: null,
  pole: null,
  fastest_lap: null,
  dnf: null,
};

function row(
  driverExternalId: string,
  position: number | null,
  status: string,
): NormalizedResultRow {
  return { driverExternalId, position, status, fastestLapRank: null };
}

const raceResult = buildOfficialSessionResult({
  sessionType: "RACE",
  poleDriverExternalId: "LEC",
  rows: [
    row("LEC", 1, "Finished"),
    row("VER", 2, "Finished"),
    row("NOR", 3, "Finished"),
    row("STR", null, "Retired"),
  ],
});

const streakResult = buildOfficialSessionResult({
  sessionType: "RACE",
  poleDriverExternalId: "LEC",
  rows: [
    row("LEC", 1, "Finished"),
    row("VER", 2, "Finished"),
    row("NOR", 3, "Finished"),
  ],
});

function paddock(
  overrides: Partial<PaddockScoringInput> = {},
): PaddockScoringInput {
  return {
    picks: {
      duelDriverExternalId: "LEC",
      safetyCarDeployed: true,
      dnfBucket: "2_3",
    },
    duel: { status: "WINNER", winnerDriverExternalId: "LEC" },
    safetyCar: { status: "RESOLVED", deployed: true },
    dnfBucket: { status: "RESOLVED", bucket: "2_3", count: 2 },
    sharesPct: { duel: 50, safetyCar: 50, dnfBucket: 50 },
    ...overrides,
  };
}

function line(
  result: SessionScoreBreakdown,
  bet: ScoreBreakdownLine["bet"],
): ScoreBreakdownLine {
  const found = result.lines.find((entry) => entry.bet === bet);
  if (!found) throw new Error(`No line for ${bet}`);
  return found;
}

function scoreRace(
  paddockInput: PaddockScoringInput,
  options: Parameters<typeof scorePrediction>[1] = {},
  picks: PredictionPicks = EMPTY_PICKS,
): SessionScoreBreakdown {
  return scorePrediction(
    {
      sessionType: "RACE",
      picks,
      odds: [],
      result: streakResult,
      paddock: paddockInput,
    },
    options,
  );
}

describe("scorePrediction — Paddock (§2.3)", () => {
  it("adds the three correct answers to the subtotal", () => {
    const result = scoreRace(paddock());

    expect(result.complete).toBe(true);
    expect(result.subtotal).toBe(45);
    expect(result.total).toBe(45);

    expect(line(result, "PADDOCK_DUEL")).toMatchObject({
      outcome: "WIN",
      basePoints: 10,
      odd: null,
      percentage: null,
      sharePct: 50,
      rarityBonus: 5,
      points: 15,
    });
    expect(line(result, "PADDOCK_SAFETY_CAR")).toMatchObject({
      outcome: "WIN",
      points: 15,
    });
    expect(line(result, "PADDOCK_DNF_BUCKET")).toMatchObject({
      outcome: "WIN",
      points: 15,
    });
  });

  it("multiplies the Paddock subtotal by DRS and the streak", () => {
    const result = scoreRace(paddock(), {
      v15: { jokers: { drsDouble: true }, streakBefore: 3 },
    });

    expect(result.subtotal).toBe(45);
    expect(result.streak).toEqual({ races: 3, percentage: 110 });
    expect(result.total).toBe(99); // round(45 × 2 × 110 / 100)
  });

  it("never applies the DNF shield to Paddock lines", () => {
    const picks: PredictionPicks = { ...EMPTY_PICKS, p1: "STR" };
    const withoutShield = scorePrediction({
      sessionType: "RACE",
      picks,
      odds: [
        {
          driverExternalId: "STR",
          podiumOdd: "12.50",
          poleOdd: "13.50",
          fastestLapOdd: "13.80",
          dnfOdd: "2.35",
        },
      ],
      result: raceResult,
      paddock: paddock(),
    });
    const withShield = scorePrediction(
      {
        sessionType: "RACE",
        picks,
        odds: [
          {
            driverExternalId: "STR",
            podiumOdd: "12.50",
            poleOdd: "13.50",
            fastestLapOdd: "13.80",
            dnfOdd: "2.35",
          },
        ],
        result: raceResult,
        paddock: paddock(),
      },
      { v15: { jokers: { dnfShield: true } } },
    );

    expect(line(withShield, "p1")).toMatchObject({
      shieldApplied: true,
      points: 156,
    });
    for (const bet of [
      "PADDOCK_DUEL",
      "PADDOCK_SAFETY_CAR",
      "PADDOCK_DNF_BUCKET",
    ] as const) {
      expect(line(withShield, bet)).toEqual(line(withoutShield, bet));
      expect(line(withShield, bet).shieldApplied).toBeUndefined();
    }
  });

  it("keeps a pending Safety Car out of the total", () => {
    const result = scoreRace(
      paddock({
        safetyCar: { status: "PENDING" },
        sharesPct: { duel: 50, safetyCar: null, dnfBucket: 50 },
      }),
    );

    expect(result.complete).toBe(false);
    expect(line(result, "PADDOCK_SAFETY_CAR")).toMatchObject({
      outcome: "PENDING_RESULT",
      points: 0,
    });
    expect(result.total).toBe(30);
  });

  it("pays nothing when the duel is void", () => {
    const result = scoreRace(
      paddock({
        duel: { status: "VOID" },
        sharesPct: { duel: 50, safetyCar: 50, dnfBucket: 50 },
      }),
    );

    expect(result.complete).toBe(true);
    expect(line(result, "PADDOCK_DUEL")).toMatchObject({
      outcome: "VOID",
      points: 0,
      sharePct: 50,
    });
    expect(result.total).toBe(30);
  });

  it("scores wrong answers at zero but keeps the share for audit", () => {
    const result = scoreRace(
      paddock({
        picks: {
          duelDriverExternalId: "VER",
          safetyCarDeployed: false,
          dnfBucket: "4_PLUS",
        },
      }),
    );

    for (const bet of [
      "PADDOCK_DUEL",
      "PADDOCK_SAFETY_CAR",
      "PADDOCK_DNF_BUCKET",
    ] as const) {
      expect(line(result, bet)).toMatchObject({
        outcome: "LOSS",
        points: 0,
        sharePct: 50,
      });
    }
    expect(result.total).toBe(0);
  });

  it("creates empty lines when the player answered nothing", () => {
    const result = scoreRace(
      paddock({
        picks: {
          duelDriverExternalId: null,
          safetyCarDeployed: null,
          dnfBucket: null,
        },
      }),
    );

    expect(result.complete).toBe(true);
    expect(result.total).toBe(0);
    for (const bet of [
      "PADDOCK_DUEL",
      "PADDOCK_SAFETY_CAR",
      "PADDOCK_DNF_BUCKET",
    ] as const) {
      expect(line(result, bet)).toMatchObject({
        outcome: "NOT_PREDICTED",
        points: 0,
      });
    }
  });

  it("requires a share for every answered question", () => {
    expect(() =>
      scoreRace(
        paddock({
          sharesPct: { duel: null, safetyCar: 50, dnfBucket: 50 },
        }),
      ),
    ).toThrow(/Missing rarity share/);
  });

  it("refuses Paddock scoring outside RACE", () => {
    const qualifying = buildOfficialSessionResult({
      sessionType: "QUALIFYING",
      rows: [row("LEC", 1, "Finished")],
    });

    expect(() =>
      scorePrediction({
        sessionType: "QUALIFYING",
        picks: EMPTY_PICKS,
        odds: [],
        result: qualifying,
        paddock: paddock(),
      }),
    ).toThrow(/RACE/);
  });
});
