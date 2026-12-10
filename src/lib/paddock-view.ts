import { z } from "zod";

import type { PaddockDnfBucket } from "./domain";
import { arePredictionsRevealed } from "./session-status";
import type {
  CircuitInsightsView,
  PaddockDistributionView,
} from "./weekend-types";

/**
 * V2 Lot A §2.1/§2.4 — view-layer helpers. Distribution is only built once the
 * session is revealed, which is what enforces the API-side masking.
 */

export function canRevealPaddock(
  session: { revealAtUtc: Date },
  now: Date,
): boolean {
  return arePredictionsRevealed(session, now);
}

export type PaddockDistributionRow = {
  duelDriverId: string | null;
  safetyCarDeployed: boolean | null;
  dnfBucket: PaddockDnfBucket | null;
};

export function buildPaddockDistribution(
  rows: readonly PaddockDistributionRow[],
  externalById: ReadonlyMap<string, string>,
): PaddockDistributionView {
  const duelCounts = new Map<string, number>();
  const safetyCarCounts = new Map<boolean, number>();
  const bucketCounts = new Map<PaddockDnfBucket, number>();
  let answered = 0;

  for (const row of rows) {
    const hasAnswer =
      row.duelDriverId !== null ||
      row.safetyCarDeployed !== null ||
      row.dnfBucket !== null;
    if (!hasAnswer) continue;
    answered += 1;

    if (row.duelDriverId) {
      const externalId = externalById.get(row.duelDriverId);
      if (externalId) {
        duelCounts.set(externalId, (duelCounts.get(externalId) ?? 0) + 1);
      }
    }
    if (row.safetyCarDeployed !== null) {
      safetyCarCounts.set(
        row.safetyCarDeployed,
        (safetyCarCounts.get(row.safetyCarDeployed) ?? 0) + 1,
      );
    }
    if (row.dnfBucket) {
      bucketCounts.set(
        row.dnfBucket,
        (bucketCounts.get(row.dnfBucket) ?? 0) + 1,
      );
    }
  }

  return {
    answered,
    duel: [...duelCounts.entries()]
      .map(([driverExternalId, count]) => ({ driverExternalId, count }))
      .sort((a, b) => b.count - a.count),
    safetyCar: [...safetyCarCounts.entries()]
      .map(([deployed, count]) => ({ deployed, count }))
      .sort((a, b) => b.count - a.count),
    dnfBucket: [...bucketCounts.entries()]
      .map(([bucket, count]) => ({ bucket, count }))
      .sort((a, b) => b.count - a.count),
  };
}

const winnerSchema = z.object({
  year: z.number().int(),
  round: z.number().int().nullable(),
  raceName: z.string(),
  driverName: z.string(),
  teamName: z.string().nullable(),
});

const penaltiesSchema = z.array(
  z.object({
    driverExternalId: z.string(),
    label: z.string(),
  }),
);

export function parseLast3Winners(
  value: unknown,
): CircuitInsightsView["lastWinners"] {
  const parsed = z.array(winnerSchema).safeParse(value);
  return parsed.success ? parsed.data : [];
}

export function parseGridPenalties(
  value: unknown,
): CircuitInsightsView["gridPenalties"] {
  const parsed = penaltiesSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}
