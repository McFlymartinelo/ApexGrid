import { describe, expect, it } from "vitest";

import {
  buildOfficialSessionResult,
  type NormalizedResultRow,
} from "@/lib/classification";
import type { BetKey } from "@/lib/domain";
import {
  applyScoreMultipliers,
  scorePrediction,
  type DriverOdds,
  type PredictionPicks,
  type ScoringOptions,
  type SessionScoreBreakdown,
} from "@/lib/scoring";

const ODDS: DriverOdds[] = [
  { driverExternalId: "LEC", podiumOdd: "1.60", poleOdd: "1.55", fastestLapOdd: "2.10", dnfOdd: "5.50" },
  { driverExternalId: "VER", podiumOdd: "1.35", poleOdd: "1.50", fastestLapOdd: "1.80", dnfOdd: "6.50" },
  { driverExternalId: "NOR", podiumOdd: "1.45", poleOdd: "1.65", fastestLapOdd: "1.95", dnfOdd: "6.00" },
  { driverExternalId: "STR", podiumOdd: "12.50", poleOdd: "13.50", fastestLapOdd: "13.80", dnfOdd: "2.35" },
  { driverExternalId: "GAS", podiumOdd: "6.50", poleOdd: "7.50", fastestLapOdd: "7.80", dnfOdd: "5.50" },
  { driverExternalId: "BOR", podiumOdd: "15.00", poleOdd: "15.00", fastestLapOdd: "15.00", dnfOdd: "2.25" },
  { driverExternalId: "MIN", podiumOdd: "1.25", poleOdd: "1.25", fastestLapOdd: "1.25", dnfOdd: "15.00" },
];

function row(
  driverExternalId: string,
  position: number | null,
  status = "Finished",
  fastestLapRank: number | null = null,
): NormalizedResultRow {
  return { driverExternalId, position, status, fastestLapRank };
}

function raceResult(
  rows: NormalizedResultRow[] = [
    row("LEC", 1, "Finished", 3),
    row("VER", 2, "Finished", 2),
    row("NOR", 3, "Finished", 1),
    row("STR", 4, "Retired", 4),
    row("GAS", 5, "Retired", 5),
    row("BOR", 6),
  ],
) {
  return buildOfficialSessionResult({
    sessionType: "RACE",
    rows,
    poleDriverExternalId: "LEC",
  });
}

const EMPTY_PICKS: PredictionPicks = {
  p1: null,
  p2: null,
  p3: null,
  pole: null,
  fastest_lap: null,
  dnf: null,
};

function picks(overrides: Partial<PredictionPicks>): PredictionPicks {
  return { ...EMPTY_PICKS, ...overrides };
}

function score(
  pred: PredictionPicks,
  options?: ScoringOptions,
  result = raceResult(),
): SessionScoreBreakdown {
  return scorePrediction(
    { sessionType: result.sessionType, picks: pred, odds: ODDS, result },
    options,
  );
}

function line(result: SessionScoreBreakdown, bet: BetKey) {
  const found = result.lines.find((entry) => entry.bet === bet);
  if (!found) throw new Error(`No line for ${bet}`);
  return found;
}

const EXACT_PICKS = picks({
  p1: "LEC",
  p2: "VER",
  p3: "NOR",
  pole: "LEC",
  fastest_lap: "NOR",
  dnf: "STR",
});

describe("scorePrediction V1.5 — chaîne §1.1", () => {
  it("keeps the legacy V1 result when no V1.5 option is passed", () => {
    const scored = score(EXACT_PICKS);
    expect(scored.version).toBe(1);
    expect(scored.total).toBe(236);
    expect(scored.subtotal).toBe(236);
    expect(scored.jokers).toBeUndefined();
    expect(scored.streak).toBeUndefined();
  });

  it("exposes version 2 and the full chain detail when V1.5 is enabled", () => {
    const scored = score(EXACT_PICKS, {
      v15: { jokers: { drsDouble: true }, streakBefore: 3 },
    });
    expect(scored.version).toBe(2);
    expect(scored.subtotal).toBe(236);
    expect(scored.jokers).toEqual({ drsDouble: true, dnfShield: false });
    expect(scored.streak).toEqual({ races: 3, percentage: 110 });
    expect(scored.total).toBe(519); // 236 × 2 × 1,10 = 519,2 → 519
  });

  it("applies the shield before DRS and streak, with one final rounding", () => {
    const shielded = score(
      picks({
        p1: "LEC",
        p2: "STR", // retired, outside the podium
        p3: "NOR",
        pole: "LEC",
        fastest_lap: "NOR",
        dnf: "STR",
      }),
      { v15: { jokers: { dnfShield: true, drsDouble: true }, streakBefore: 3 } },
    );

    expect(line(shielded, "p2")).toMatchObject({
      outcome: "MISS",
      points: 156,
      percentage: 50,
      shieldApplied: true,
    });
    expect(shielded.subtotal).toBe(350); // 50 + 156 + 45 + 23 + 29 + 47
    expect(shielded.total).toBe(770); // 350 × 2 × 1,10
  });

  it("does not apply the shield to pole, fastest lap or the DNF bet", () => {
    const scored = score(
      picks({
        p1: "LEC",
        p2: "STR",
        p3: "NOR",
        pole: "STR",
        fastest_lap: "STR",
        dnf: "STR",
      }),
      { v15: { jokers: { dnfShield: true } } },
    );

    expect(line(scored, "pole")).toMatchObject({ outcome: "LOSS", points: 0 });
    expect(line(scored, "fastest_lap")).toMatchObject({
      outcome: "LOSS",
      points: 0,
    });
    expect(line(scored, "dnf")).toMatchObject({
      outcome: "WIN",
      points: 47,
      percentage: 100,
    });
    expect(line(scored, "dnf").shieldApplied).toBeUndefined();
  });

  it("without the shield, the same grid scores much less", () => {
    const scored = score(
      picks({
        p1: "LEC",
        p2: "STR",
        p3: "NOR",
        pole: "LEC",
        fastest_lap: "NOR",
        dnf: "STR",
      }),
      { v15: { jokers: { drsDouble: true }, streakBefore: 3 } },
    );
    expect(line(scored, "p2")).toMatchObject({
      points: 78,
      outcome: "TOP10_CONSOLATION",
    });
    expect(scored.subtotal).toBe(272);
    expect(scored.total).toBe(598); // 272 × 2 × 1,10 = 598,4 → 598
  });

  it("ignores the streak outside the race", () => {
    const qualifying = buildOfficialSessionResult({
      sessionType: "QUALIFYING",
      rows: [row("LEC", 1), row("VER", 2), row("NOR", 3)],
    });
    const scored = scorePrediction(
      {
        sessionType: "QUALIFYING",
        picks: picks({ p1: "LEC", p2: "VER", p3: "NOR" }),
        odds: ODDS,
        result: qualifying,
      },
      { v15: { streakBefore: 5 } },
    );

    expect(scored.streak).toBeNull();
    expect(scored.total).toBe(137);
  });

  it("allows DRS on a sprint and doubles the subtotal", () => {
    const sprint = buildOfficialSessionResult({
      sessionType: "SPRINT",
      rows: [row("LEC", 1), row("VER", 2), row("NOR", 3)],
      poleDriverExternalId: "LEC",
    });
    const scored = scorePrediction(
      {
        sessionType: "SPRINT",
        picks: picks({ p1: "LEC", p2: "VER", p3: "NOR" }),
        odds: ODDS,
        result: sprint,
      },
      { v15: { jokers: { drsDouble: true } } },
    );

    expect(scored.subtotal).toBe(137);
    expect(scored.total).toBe(274);
  });

  it("rejects the shield in qualifying and the late swap outside the race", () => {
    const qualifying = buildOfficialSessionResult({
      sessionType: "QUALIFYING",
      rows: [row("LEC", 1)],
    });
    expect(() =>
      scorePrediction(
        {
          sessionType: "QUALIFYING",
          picks: picks({ p1: "LEC" }),
          odds: ODDS,
          result: qualifying,
        },
        { v15: { jokers: { dnfShield: true } } },
      ),
    ).toThrow(/QUALIFYING/);

    const sprint = buildOfficialSessionResult({
      sessionType: "SPRINT",
      rows: [row("LEC", 1)],
    });
    expect(() =>
      scorePrediction(
        {
          sessionType: "SPRINT",
          picks: picks({ p1: "LEC" }),
          odds: ODDS,
          result: sprint,
        },
        {
          v15: {
            lateSwap: { slot: "p1", oldDriverExternalId: "HAM" },
          },
        },
      ),
    ).toThrow(/RACE/);
  });
});

describe("bouclier DNF (§1.1 step 3)", () => {
  it.each(["p1", "p2", "p3"] as const)(
    "replaces 0 by 50 %% of the base on %s for a retired driver",
    (slot) => {
      const scored = score(picks({ [slot]: "STR" }), {
        v15: { jokers: { dnfShield: true } },
      });
      expect(line(scored, slot)).toMatchObject({
        outcome: "MISS",
        points: 156,
        percentage: 50,
        shieldApplied: true,
      });
    },
  );

  it.each(["Retired", "Did not start", "Disqualified"])(
    "shields a podium driver classified %s",
    (status) => {
      const result = buildOfficialSessionResult({
        sessionType: "RACE",
        rows: [
          row("LEC", 1),
          row("VER", 2),
          row("NOR", 3),
          row("STR", 4, status),
        ],
        poleDriverExternalId: "LEC",
      });
      const scored = score(picks({ p2: "STR" }), {
        v15: { jokers: { dnfShield: true } },
      }, result);
      expect(line(scored, "p2")).toMatchObject({
        outcome: "MISS",
        points: 156,
        percentage: 50,
        shieldApplied: true,
      });
    },
  );

  it("leaves a non-DNF miss at zero", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [
        row("LEC", 1),
        row("VER", 2),
        row("NOR", 3),
        row("BOR", 11),
      ],
      poleDriverExternalId: "LEC",
    });
    const scored = score(
      picks({ p1: "BOR" }),
      { v15: { jokers: { dnfShield: true } } },
      result,
    );
    expect(line(scored, "p1")).toMatchObject({ outcome: "MISS", points: 0 });
    expect(line(scored, "p1").shieldApplied).toBeUndefined();
  });

  it("never shields a pending result", () => {
    const incomplete = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [row("LEC", 1), row("STR", 4, "Retired")],
      poleDriverExternalId: "LEC",
    });
    const scored = score(picks({ p3: "STR" }), {
      v15: { jokers: { dnfShield: true } },
    }, incomplete);
    expect(line(scored, "p3")).toMatchObject({
      outcome: "PENDING_RESULT",
      points: 0,
    });
    expect(line(scored, "p3").shieldApplied).toBeUndefined();
  });
});

describe("série appliquée à la course (§1.4)", () => {
  it.each([
    [3, 260],
    [4, 283],
    [5, 307],
  ])("streak %i → total %i on the exact race", (streakBefore, expected) => {
    const scored = score(EXACT_PICKS, { v15: { streakBefore } });
    expect(scored.streak).toEqual({
      races: streakBefore,
      percentage: streakBefore >= 5 ? 130 : 100 + (streakBefore - 2) * 10,
    });
    expect(scored.total).toBe(expected);
  });

  it("caps the multiplier at ×1,30 from a streak of 5", () => {
    const five = score(EXACT_PICKS, { v15: { streakBefore: 5 } });
    const six = score(EXACT_PICKS, { v15: { streakBefore: 6 } });
    expect(five.streak?.percentage).toBe(130);
    expect(six.streak?.percentage).toBe(130);
    expect(six.total).toBe(five.total);
  });

  it("combines DRS and streak at the maximum ×2 × 1,30 without drift", () => {
    const extreme = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [
        row("BOR", 1, "Finished", 2),
        row("STR", 2, "Finished", 1),
        row("GAS", 3, "Finished", 3),
        row("MIN", 10, "Retired"),
      ],
      poleDriverExternalId: "BOR",
    });
    const scored = score(
      picks({
        p1: "BOR",
        p2: "STR",
        p3: "GAS",
        pole: "BOR",
        fastest_lap: "STR",
        dnf: "MIN",
      }),
      { v15: { jokers: { drsDouble: true }, streakBefore: 5 } },
      extreme,
    );

    expect(scored.subtotal).toBe(1795);
    expect(scored.total).toBe(4667); // 1795 × 2 × 1,3
    expect(Number.isInteger(scored.total)).toBe(true);
    expect(scored.lines.every((entry) => Number.isInteger(entry.points))).toBe(
      true,
    );
  });

  it("keeps extreme odds 1.25 and 15.00 exact in the chain", () => {
    const extreme = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [row("MIN", 1), row("BOR", 2), row("NOR", 3)],
      poleDriverExternalId: "MIN",
    });
    const scored = score(
      picks({ p1: "MIN", p2: "BOR" }),
      { v15: { jokers: { drsDouble: true }, streakBefore: 3 } },
      extreme,
    );
    expect(line(scored, "p1").points).toBe(39); // 25 × 1,25 × 125 %
    expect(line(scored, "p2").points).toBe(469); // 25 × 15,00 × 125 %
    expect(scored.subtotal).toBe(508);
    expect(scored.total).toBe(1118); // 508 × 2 × 1,10 = 1117,6 → 1118
  });
});

describe("arrondi unique (§1.1 step 7)", () => {
  it("rounds .5 upwards only once", () => {
    expect(applyScoreMultipliers(5, { streakPercentage: 110 })).toBe(6); // 5,5
    expect(applyScoreMultipliers(25, { streakPercentage: 110 })).toBe(28); // 27,5
    expect(applyScoreMultipliers(15, { drsDouble: true, streakPercentage: 130 })).toBe(39);
    expect(applyScoreMultipliers(236, { drsDouble: true, streakPercentage: 110 })).toBe(519);
  });

  it("rejects invalid inputs", () => {
    expect(() => applyScoreMultipliers(-1)).toThrow();
    expect(() => applyScoreMultipliers(1.5)).toThrow();
    expect(() =>
      applyScoreMultipliers(100, { streakPercentage: 105 }),
    ).toThrow();
  });

  it("keeps the total equal to the multiplier of the subtotal", () => {
    const scored = score(EXACT_PICKS, {
      v15: { jokers: { drsDouble: true }, streakBefore: 4 },
    });
    expect(scored.total).toBe(
      Math.round((scored.subtotal * 2 * (scored.streak?.percentage ?? 100)) / 100),
    );
  });
});

describe("échange tardif dans le breakdown (§3.3)", () => {
  it("mentions the replaced driver without changing the new driver's odds", () => {
    const scored = score(EXACT_PICKS, {
      v15: {
        lateSwap: { slot: "p3", oldDriverExternalId: "HAM" },
      },
    });

    expect(scored.lateSwap).toEqual({
      slot: "p3",
      oldDriverExternalId: "HAM",
    });
    expect(line(scored, "p3")).toMatchObject({
      driverExternalId: "NOR",
      odd: "1.45",
      points: 45,
      swappedFromDriverExternalId: "HAM",
    });
    expect(scored.total).toBe(236);
  });

  it("is serialisable to JSON without loss", () => {
    const scored = score(
      picks({ p1: "LEC", p2: "STR", p3: "NOR" }),
      {
        v15: {
          jokers: { drsDouble: true, dnfShield: true },
          streakBefore: 3,
          lateSwap: { slot: "p2", oldDriverExternalId: "VER" },
        },
      },
    );
    expect(JSON.parse(JSON.stringify(scored))).toEqual(scored);
  });
});
