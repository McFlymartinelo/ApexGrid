import { and, eq, isNull, ne } from "drizzle-orm";

import { getDb } from "./db";
import {
  driverOdds,
  drivers,
  grandsPrix,
  predictionChanges,
  predictions,
  seasonJokers,
  sessions,
} from "./db/schema";
import {
  ensureSeasonJokers,
} from "./jokers-service";
import {
  evaluateLateSwap,
  LATE_SWAP_SLOTS,
  type LateSwapError,
  type LateSwapSlot,
} from "./late-swap";

type Db = ReturnType<typeof getDb>;

export type LateSwapServiceError =
  | LateSwapError
  | "SESSION_NOT_FOUND"
  | "INTERNAL";

export type LateSwapResult =
  | {
      ok: true;
      detail: { slot: LateSwapSlot; oldCode: string; newCode: string };
    }
  | { ok: false; error: LateSwapServiceError };

function slotColumn(slot: LateSwapSlot) {
  switch (slot) {
    case "p1":
      return "p1DriverId" as const;
    case "p2":
      return "p2DriverId" as const;
    case "p3":
      return "p3DriverId" as const;
  }
}

/**
 * V1.5 §3.3 — dedicated write path for the late swap. The normal prediction
 * save path keeps returning 409 once the race is locked; only this function
 * may mutate the podium during `[lock_at_utc, start − 5 min]`.
 *
 * Transaction: lock session → lock joker → re-check window/type/grid/podium
 * → atomic joker consumption → prediction update → `prediction_changes` audit.
 */
export async function applyLateSwap(input: {
  userId: string;
  sessionId: string;
  slot: LateSwapSlot;
  newDriverExternalId: string;
  now?: Date;
}): Promise<LateSwapResult> {
  if (!LATE_SWAP_SLOTS.includes(input.slot)) {
    return { ok: false, error: "INTERNAL" };
  }

  const db = getDb();
  const now = input.now ?? new Date();

  try {
    return await db.transaction(async (tx): Promise<LateSwapResult> => {
      const executor = tx as unknown as Db;

      const [session] = await executor
        .select()
        .from(sessions)
        .where(eq(sessions.id, input.sessionId))
        .for("update");
      if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };

      const [grandPrix] = await executor
        .select({ seasonId: grandsPrix.seasonId })
        .from(grandsPrix)
        .where(eq(grandsPrix.id, session.grandPrixId))
        .limit(1);
      if (!grandPrix) return { ok: false, error: "SESSION_NOT_FOUND" };

      await ensureSeasonJokers(executor, input.userId, grandPrix.seasonId);

      const [joker] = await executor
        .select()
        .from(seasonJokers)
        .where(
          and(
            eq(seasonJokers.userId, input.userId),
            eq(seasonJokers.seasonId, grandPrix.seasonId),
            eq(seasonJokers.type, "UNDERCUT_LATE_SWAP"),
          ),
        )
        .for("update");
      if (!joker) return { ok: false, error: "INTERNAL" };

      const [prediction] = await executor
        .select()
        .from(predictions)
        .where(
          and(
            eq(predictions.userId, input.userId),
            eq(predictions.sessionId, session.id),
          ),
        )
        .limit(1);

      const driverRows = await executor
        .select()
        .from(drivers)
        .where(eq(drivers.seasonId, grandPrix.seasonId));
      const driverByExternal = new Map(
        driverRows.map((driver) => [driver.externalId, driver]),
      );
      const codeById = new Map(
        driverRows.map((driver) => [driver.id, driver.code]),
      );
      const newDriver = driverByExternal.get(input.newDriverExternalId);

      const oddsRows = await executor
        .select({ driverId: driverOdds.driverId })
        .from(driverOdds)
        .where(eq(driverOdds.sessionId, session.id));

      const [otherJoker] = await executor
        .select({ id: seasonJokers.id })
        .from(seasonJokers)
        .where(
          and(
            eq(seasonJokers.userId, input.userId),
            eq(seasonJokers.usedOnSessionId, session.id),
            ne(seasonJokers.id, joker.id),
          ),
        )
        .limit(1);

      const column = slotColumn(input.slot);
      const oldDriverId = prediction?.[column] ?? null;
      if (!prediction || !oldDriverId) {
        return { ok: false, error: "NO_PREDICTION" };
      }

      const evaluation = evaluateLateSwap({
        sessionType: session.type,
        status: session.status,
        lockAtUtc: session.lockAtUtc,
        startsAtUtc: session.startsAtUtc,
        now,
        hasPrediction: true,
        usedOnSessionId: joker.usedOnSessionId,
        otherJokerOnSession: otherJoker !== undefined,
        oldDriverId,
        newDriverId: newDriver?.id ?? "",
        // Uniqueness is enforced across the whole Top 10, not only the podium.
        podiumDriverIds: [
          prediction.p1DriverId,
          prediction.p2DriverId,
          prediction.p3DriverId,
          prediction.p4DriverId,
          prediction.p5DriverId,
          prediction.p6DriverId,
          prediction.p7DriverId,
          prediction.p8DriverId,
          prediction.p9DriverId,
          prediction.p10DriverId,
        ].filter((driverId): driverId is string => driverId !== null),
        knownDriverIds: new Set(
          driverRows
            .filter((driver) => driver.isActive)
            .map((driver) => driver.id),
        ),
        oddsDriverIds: new Set(oddsRows.map((row) => row.driverId)),
      });
      if (!evaluation.ok) return evaluation;

      const consumed = await executor
        .update(seasonJokers)
        .set({
          usedOnSessionId: session.id,
          activatedAtUtc: now,
          payloadJson: {
            slot: input.slot,
            old_driver_id: oldDriverId,
            new_driver_id: newDriver!.id,
          },
        })
        .where(
          and(
            eq(seasonJokers.id, joker.id),
            isNull(seasonJokers.usedOnSessionId),
          ),
        )
        .returning({ id: seasonJokers.id });
      if (consumed.length === 0) {
        return { ok: false, error: "JOKER_ALREADY_USED" };
      }

      const before = {
        p1: prediction.p1DriverId,
        p2: prediction.p2DriverId,
        p3: prediction.p3DriverId,
        p4: prediction.p4DriverId,
        p5: prediction.p5DriverId,
        p6: prediction.p6DriverId,
        p7: prediction.p7DriverId,
        p8: prediction.p8DriverId,
        p9: prediction.p9DriverId,
        p10: prediction.p10DriverId,
        pole: prediction.poleDriverId,
        fastest_lap: prediction.fastestLapDriverId,
        dnf: prediction.dnfDriverId,
      };
      const after = { ...before, [input.slot]: newDriver!.id };

      await executor
        .update(predictions)
        .set({ [column]: newDriver!.id, updatedAtUtc: now })
        .where(eq(predictions.id, prediction.id));

      await executor.insert(predictionChanges).values({
        predictionId: prediction.id,
        userId: input.userId,
        sessionId: session.id,
        source: "JOKER_SWAP",
        beforeJson: before,
        afterJson: after,
        createdAtUtc: now,
      });

      return {
        ok: true,
        detail: {
          slot: input.slot,
          oldCode: codeById.get(oldDriverId) ?? "—",
          newCode: newDriver!.code,
        },
      };
    });
  } catch (error) {
    console.error(
      "[late-swap] apply failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}
