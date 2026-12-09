import { ODDS_MAX_CENTS, ODDS_MIN_CENTS } from "./domain";

/**
 * Odds are stored as PostgreSQL `numeric(5,2)` and arrive as strings
 * (`"1.25"`). They are manipulated as integer cents only — never
 * `parseFloat(value) * 100` (§4).
 */

const ODD_PATTERN = /^(\d{1,2})(?:\.(\d{1,2}))?$/;

export function isOddInRange(cents: number): boolean {
  return (
    Number.isInteger(cents) &&
    cents >= ODDS_MIN_CENTS &&
    cents <= ODDS_MAX_CENTS
  );
}

/** "1.25" → 125. Throws on malformed or out-of-bounds values. */
export function parseOddToCents(odd: string): number {
  const match = ODD_PATTERN.exec(odd.trim());
  if (!match) {
    throw new Error(`Invalid odd format: "${odd}"`);
  }

  const whole = Number(match[1]);
  const fraction = (match[2] ?? "").padEnd(2, "0");
  const cents = whole * 100 + Number(fraction);

  if (!isOddInRange(cents)) {
    throw new Error(
      `Odd out of bounds [${ODDS_MIN_CENTS}, ${ODDS_MAX_CENTS}] cents: "${odd}"`,
    );
  }
  return cents;
}

/** 125 → "1.25", 1500 → "15.00". */
export function formatOddCents(cents: number): string {
  if (!isOddInRange(cents)) {
    throw new Error(
      `Odd out of bounds [${ODDS_MIN_CENTS}, ${ODDS_MAX_CENTS}] cents: ${cents}`,
    );
  }
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

/* -------------------------------------------------------------------------- */
/* Default odds generation (§2.3)                                             */
/* -------------------------------------------------------------------------- */

export type StandingEntry = {
  driverExternalId: string;
  /** Championship position, 1-based. */
  position: number;
  points?: number;
};

export type GeneratedDriverOdds = {
  driverExternalId: string;
  podiumOdd: string;
  poleOdd: string;
  fastestLapOdd: string;
  dnfOdd: string;
};

/**
 * Documented monotone curve.
 *
 * Input: championship standings (previous season at the start of a season),
 * sorted by position. Each rank i ∈ [0, N-1] is normalised to
 * `t = i / (N - 1)` ∈ [0, 1].
 *
 *   podium      = 125 + 1375 · t^0.85   → 1.25 … 15.00   (increasing)
 *   pole        = 130 + 1370 · t^0.80   → 1.30 … 15.00   (increasing)
 *   fastest lap = 160 + 1340 · t^0.75   → 1.60 … 15.00   (increasing)
 *   DNF         = 650 -  425 · t        → 6.50 …  2.25   (decreasing)
 *
 * Consequences, checked by the tests:
 * - every odd stays inside [1.25, 15.00];
 * - podium ≤ pole ≤ fastest lap for every rank (equal at the back);
 * - a more reliable driver (better rank) has higher DNF odds;
 * - identical standings always produce identical strings (2 decimals).
 *
 * The curve is deliberately simple, not a betting model: the admin can
 * override every value before publication (§2.3).
 */
export function generateDefaultOdds(
  standings: readonly StandingEntry[],
): GeneratedDriverOdds[] {
  if (standings.length === 0) return [];

  const seen = new Set<string>();
  for (const entry of standings) {
    if (
      !Number.isInteger(entry.position) ||
      entry.position < 1
    ) {
      throw new Error(
        `Invalid championship position for ${entry.driverExternalId}: ${entry.position}`,
      );
    }
    if (seen.has(entry.driverExternalId)) {
      throw new Error(`Duplicate driver in standings: ${entry.driverExternalId}`);
    }
    seen.add(entry.driverExternalId);
  }

  const sorted = [...standings].sort(
    (a, b) =>
      a.position - b.position ||
      (b.points ?? 0) - (a.points ?? 0) ||
      a.driverExternalId.localeCompare(b.driverExternalId),
  );

  const lastIndex = sorted.length - 1;

  return sorted.map((entry, index) => {
    const t = lastIndex === 0 ? 0 : index / lastIndex;

    const podium = Math.round(125 + 1375 * Math.pow(t, 0.85));
    const pole = Math.round(130 + 1370 * Math.pow(t, 0.8));
    const fastestLap = Math.round(160 + 1340 * Math.pow(t, 0.75));
    const dnf = Math.round(650 - 425 * t);

    return {
      driverExternalId: entry.driverExternalId,
      podiumOdd: formatOddCents(podium),
      poleOdd: formatOddCents(pole),
      fastestLapOdd: formatOddCents(fastestLap),
      dnfOdd: formatOddCents(dnf),
    };
  });
}
