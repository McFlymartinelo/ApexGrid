import { describe, expect, it } from "vitest";

import {
  formatOddCents,
  generateDefaultOdds,
  isOddInRange,
  parseOddToCents,
  type StandingEntry,
} from "@/lib/odds";

const STANDINGS: StandingEntry[] = Array.from({ length: 20 }, (_, index) => ({
  driverExternalId: `driver-${index + 1}`,
  position: index + 1,
  points: 500 - index * 20,
}));

describe("parseOddToCents / formatOddCents (§4)", () => {
  it.each([
    ["1.25", 125],
    ["15.00", 1500],
    ["1.3", 130],
    ["15", 1500],
    [" 1.25 ", 125],
    ["2.05", 205],
  ] as const)("parses %s as %i cents without floats", (odd, cents) => {
    expect(parseOddToCents(odd)).toBe(cents);
  });

  it.each(["abc", "", "1.255", "1,25", "-1.25", "0.99", "15.01", "100.00"])(
    "rejects invalid odd %s",
    (odd) => {
      expect(() => parseOddToCents(odd)).toThrow();
    },
  );

  it("formats cents back to two decimals", () => {
    expect(formatOddCents(125)).toBe("1.25");
    expect(formatOddCents(130)).toBe("1.30");
    expect(formatOddCents(1500)).toBe("15.00");
  });

  it("rejects out-of-range or non-integer cents", () => {
    expect(isOddInRange(125)).toBe(true);
    expect(isOddInRange(1500)).toBe(true);
    expect(isOddInRange(124)).toBe(false);
    expect(isOddInRange(1501)).toBe(false);
    expect(isOddInRange(130.5)).toBe(false);
    expect(() => formatOddCents(1501)).toThrow();
  });
});

describe("generateDefaultOdds (§2.3)", () => {
  const odds = generateDefaultOdds(STANDINGS);

  it("generates one bounded, two-decimal entry per driver", () => {
    expect(odds).toHaveLength(20);
    expect(odds.map((entry) => entry.driverExternalId)).toEqual(
      STANDINGS.map((entry) => entry.driverExternalId),
    );

    for (const entry of odds) {
      for (const value of [
        entry.podiumOdd,
        entry.poleOdd,
        entry.fastestLapOdd,
        entry.dnfOdd,
      ]) {
        expect(value).toMatch(/^\d{1,2}\.\d{2}$/);
        expect(isOddInRange(parseOddToCents(value))).toBe(true);
      }
    }
  });

  it("anchors the curve at 1.25/1.30/1.60/6.50 and 15.00/2.25", () => {
    expect(odds[0]).toMatchObject({
      podiumOdd: "1.25",
      poleOdd: "1.30",
      fastestLapOdd: "1.60",
      dnfOdd: "6.50",
    });
    expect(odds[19]).toMatchObject({
      podiumOdd: "15.00",
      poleOdd: "15.00",
      fastestLapOdd: "15.00",
      dnfOdd: "2.25",
    });
  });

  it("is monotone and coherent across the whole grid", () => {
    const cents = odds.map((entry) => ({
      podium: parseOddToCents(entry.podiumOdd),
      pole: parseOddToCents(entry.poleOdd),
      fastestLap: parseOddToCents(entry.fastestLapOdd),
      dnf: parseOddToCents(entry.dnfOdd),
    }));

    for (let i = 1; i < cents.length; i += 1) {
      const previous = cents[i - 1]!;
      const current = cents[i]!;
      expect(current.podium).toBeGreaterThanOrEqual(previous.podium);
      expect(current.pole).toBeGreaterThanOrEqual(previous.pole);
      expect(current.fastestLap).toBeGreaterThanOrEqual(previous.fastestLap);
      expect(current.dnf).toBeLessThanOrEqual(previous.dnf);
    }

    for (const entry of cents) {
      expect(entry.podium).toBeLessThanOrEqual(entry.pole);
      expect(entry.pole).toBeLessThanOrEqual(entry.fastestLap);
    }
  });

  it("is deterministic regardless of the input order", () => {
    const shuffled = [...STANDINGS].reverse();
    expect(generateDefaultOdds(shuffled)).toEqual(odds);
  });

  it("does not mutate the standings array", () => {
    const original = STANDINGS.map((entry) => entry.driverExternalId);
    generateDefaultOdds([...STANDINGS].reverse());
    expect(STANDINGS.map((entry) => entry.driverExternalId)).toEqual(original);
  });

  it("handles empty and single-driver standings", () => {
    expect(generateDefaultOdds([])).toEqual([]);
    expect(
      generateDefaultOdds([
        { driverExternalId: "solo", position: 1, points: 0 },
      ]),
    ).toEqual([
      {
        driverExternalId: "solo",
        podiumOdd: "1.25",
        poleOdd: "1.30",
        fastestLapOdd: "1.60",
        dnfOdd: "6.50",
      },
    ]);
  });

  it("rejects malformed standings instead of inventing odds", () => {
    expect(() =>
      generateDefaultOdds([
        { driverExternalId: "a", position: 0 },
      ]),
    ).toThrow(/position/);
    expect(() =>
      generateDefaultOdds([
        { driverExternalId: "a", position: 1 },
        { driverExternalId: "a", position: 2 },
      ]),
    ).toThrow(/Duplicate/);
  });
});
