import { and, eq } from "drizzle-orm";

import { getDb } from "../db";
import {
  driverOdds,
  drivers,
  predictions,
} from "../db/schema";
import {
  canonicalDriverIdFromFullName,
  isKnownLegacyDriverId,
} from "../driver-identity";

type Db = ReturnType<typeof getDb>;

export type DriverRepairResult = {
  /** Alias rows merged into their canonical driver row. */
  merged: number;
  /** Alias rows renamed in place (no canonical row existed yet). */
  renamed: number;
  predictionsMoved: number;
  oddsMoved: number;
  warnings: string[];
};

const PREDICTION_DRIVER_COLUMNS = [
  "p1DriverId",
  "p2DriverId",
  "p3DriverId",
  "p4DriverId",
  "p5DriverId",
  "p6DriverId",
  "p7DriverId",
  "p8DriverId",
  "p9DriverId",
  "p10DriverId",
  "poleDriverId",
  "fastestLapDriverId",
  "dnfDriverId",
] as const;

/**
 * Repairs legacy/ambiguous driver ids (`verstappen` → `max_verstappen`):
 * predictions and odds are re-pointed to the canonical row, then the alias row
 * is removed. This is what makes the admin resync action retroactive on an
 * already imported race such as Abu Dhabi R23.
 */
export async function repairLegacyDriverIds(
  seasonId: string,
): Promise<DriverRepairResult> {
  const db = getDb();
  const result: DriverRepairResult = {
    merged: 0,
    renamed: 0,
    predictionsMoved: 0,
    oddsMoved: 0,
    warnings: [],
  };

  await db.transaction(async (tx) => {
    const executor = tx as unknown as Db;
    const rows = await executor
      .select()
      .from(drivers)
      .where(eq(drivers.seasonId, seasonId));

    for (const row of rows) {
      if (!isKnownLegacyDriverId(row.externalId)) continue;

      const canonicalId = canonicalDriverIdFromFullName(
        row.externalId,
        row.fullName,
      );
      if (canonicalId === row.externalId) continue;

      const target = rows.find(
        (candidate) =>
          candidate.id !== row.id && candidate.externalId === canonicalId,
      );

      if (!target) {
        await executor
          .update(drivers)
          .set({ externalId: canonicalId })
          .where(eq(drivers.id, row.id));
        row.externalId = canonicalId;
        result.renamed += 1;
        continue;
      }

      // Predictions: re-point every position and fact column.
      for (const column of PREDICTION_DRIVER_COLUMNS) {
        const updated = await executor
          .update(predictions)
          .set({ [column]: target.id })
          .where(eq(predictions[column], row.id))
          .returning({ id: predictions.id });
        result.predictionsMoved += updated.length;
      }

      // Odds: avoid violating (session, driver) uniqueness when both rows have
      // odds for the same session.
      const aliasOdds = await executor
        .select()
        .from(driverOdds)
        .where(eq(driverOdds.driverId, row.id));
      for (const odd of aliasOdds) {
        const [existing] = await executor
          .select({ id: driverOdds.id })
          .from(driverOdds)
          .where(
            and(
              eq(driverOdds.sessionId, odd.sessionId),
              eq(driverOdds.driverId, target.id),
            ),
          )
          .limit(1);

        if (existing) {
          await executor
            .delete(driverOdds)
            .where(eq(driverOdds.id, odd.id));
        } else {
          await executor
            .update(driverOdds)
            .set({ driverId: target.id })
            .where(eq(driverOdds.id, odd.id));
          result.oddsMoved += 1;
        }
      }

      if (result.predictionsMoved > 0) {
        result.warnings.push(
          `Moved predictions referencing ${row.externalId} to ${canonicalId}.`,
        );
      }

      await executor.delete(drivers).where(eq(drivers.id, row.id));
      result.merged += 1;
    }
  });

  return result;
}
