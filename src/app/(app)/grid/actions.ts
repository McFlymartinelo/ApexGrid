"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/current-user";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { getDb } from "@/lib/db";
import { isPoleLocked, poleLockAt } from "@/lib/pole-lock";
import {
  driverOdds,
  drivers,
  grandsPrix,
  paddockDuels,
  paddockPicks,
  predictions,
  sessions,
} from "@/lib/db/schema";
import { PADDOCK_DNF_BUCKETS, isQualifyingSession } from "@/lib/domain";
import {
  hasAnyPaddockPick,
  validatePaddockWrite,
  type SavePaddockResult,
} from "@/lib/paddock-write";
import { JOKER_TYPES, type JokerActionResult, type JokerType } from "@/lib/jokers";
import {
  activateJoker,
  deactivateJoker,
} from "@/lib/jokers-service";
import {
  LATE_SWAP_SLOTS,
  type LateSwapActionResult,
  type LateSwapSlot,
} from "@/lib/late-swap";
import { applyLateSwap } from "@/lib/late-swap-service";
import { validatePredictionWrite } from "@/lib/prediction-write";
import { checkPredictionWrite } from "@/lib/session-status";
import type {
  SavePredictionInput,
  SavePredictionResult,
} from "@/lib/weekend-types";

const picksSchema = z.object({
  p1: z.string().min(1).max(64).nullable(),
  p2: z.string().min(1).max(64).nullable(),
  p3: z.string().min(1).max(64).nullable(),
  p4: z.string().min(1).max(64).nullable(),
  p5: z.string().min(1).max(64).nullable(),
  p6: z.string().min(1).max(64).nullable(),
  p7: z.string().min(1).max(64).nullable(),
  p8: z.string().min(1).max(64).nullable(),
  p9: z.string().min(1).max(64).nullable(),
  p10: z.string().min(1).max(64).nullable(),
  pole: z.string().min(1).max(64).nullable(),
  fastest_lap: z.string().min(1).max(64).nullable(),
  dnf: z.string().min(1).max(64).nullable(),
});

const inputSchema = z.object({
  sessionId: z.string().uuid(),
  picks: picksSchema,
});

const jokerInputSchema = z.object({
  sessionId: z.string().uuid(),
  type: z.enum(JOKER_TYPES),
});

const lateSwapInputSchema = z.object({
  sessionId: z.string().uuid(),
  slot: z.enum(LATE_SWAP_SLOTS),
  newDriverExternalId: z.string().min(1).max(64),
});

/**
 * Saves the current user's grid. All rules are re-checked server-side, inside
 * a transaction that locks the session row: status, clock, odds publication,
 * session matrix, active drivers and odds.
 */
export async function savePrediction(
  input: SavePredictionInput,
): Promise<SavePredictionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const db = getDb();

    const outcome = await db.transaction(
      async (tx): Promise<SavePredictionResult> => {
        const [session] = await tx
          .select()
          .from(sessions)
          .where(eq(sessions.id, parsed.data.sessionId))
          .for("update");

        if (!session) {
          return { ok: false, error: "SESSION_NOT_FOUND" };
        }

        const [grandPrix] = await tx
          .select({
            seasonId: grandsPrix.seasonId,
            extraSessionsJson: grandsPrix.extraSessionsJson,
          })
          .from(grandsPrix)
          .where(eq(grandsPrix.id, session.grandPrixId))
          .limit(1);

        if (!grandPrix) {
          return { ok: false, error: "SESSION_NOT_FOUND" };
        }

        const weekendSessions = await tx
          .select({ type: sessions.type, startsAtUtc: sessions.startsAtUtc })
          .from(sessions)
          .where(eq(sessions.grandPrixId, session.grandPrixId));
        const poleLock = poleLockAt({
          type: session.type,
          sessions: weekendSessions,
          extraSessionsJson: grandPrix.extraSessionsJson,
        });

        const activeDrivers = await tx
          .select({ id: drivers.id, externalId: drivers.externalId })
          .from(drivers)
          .where(
            and(
              eq(drivers.seasonId, grandPrix.seasonId),
              eq(drivers.isActive, true),
            ),
          );

        const oddsRows = await tx
          .select({ driverExternalId: drivers.externalId })
          .from(driverOdds)
          .innerJoin(drivers, eq(driverOdds.driverId, drivers.id))
          .where(eq(driverOdds.sessionId, session.id));

        const now = new Date();
        const poleLocked = isPoleLocked(poleLock, now);
        const validation = validatePredictionWrite({
          sessionType: session.type,
          timing: {
            status: session.status,
            lockAtUtc: session.lockAtUtc,
            startsAtUtc: session.startsAtUtc,
            endsAtUtc: session.endsAtUtc,
            liveEnabled: session.openf1SessionKey !== null,
          },
          // Once decided, the stored pole is kept whatever the client sends.
          picks: poleLocked
            ? { ...parsed.data.picks, pole: null }
            : parsed.data.picks,
          oddsPublished: session.oddsPublishedAt !== null,
          allowedDriverIds: new Set(
            activeDrivers.map((driver) => driver.externalId),
          ),
          oddsDriverIds: new Set(
            oddsRows.map((row) => row.driverExternalId),
          ),
          now,
        });

        if (!validation.ok) {
          return { ok: false, error: validation.reason };
        }

        // The clock may have crossed lock_at_utc while loading the grid.
        const finalNow = new Date();
        const finalCheck = checkPredictionWrite(
          {
            status: session.status,
            lockAtUtc: session.lockAtUtc,
            startsAtUtc: session.startsAtUtc,
            endsAtUtc: session.endsAtUtc,
            liveEnabled: session.openf1SessionKey !== null,
          },
          finalNow,
        );
        if (!finalCheck.writable) {
          return { ok: false, error: finalCheck.reason };
        }

        const driverIdByExternal = new Map(
          activeDrivers.map((driver) => [driver.externalId, driver.id]),
        );

        const requiredDriverId = (externalId: string | null): string => {
          const driverId = externalId
            ? driverIdByExternal.get(externalId)
            : undefined;
          if (!driverId) {
            throw new Error("Validated driver id is missing.");
          }
          return driverId;
        };

        const optionalDriverId = (externalId: string | null): string | null =>
          externalId ? (driverIdByExternal.get(externalId) ?? null) : null;

        const picks = validation.picks;
        let poleDriverId = optionalDriverId(picks.pole);
        if (poleLocked) {
          const [stored] = await tx
            .select({ poleDriverId: predictions.poleDriverId })
            .from(predictions)
            .where(
              and(
                eq(predictions.userId, user.id),
                eq(predictions.sessionId, session.id),
              ),
            )
            .limit(1);
          poleDriverId = stored?.poleDriverId ?? null;
        }
        // RACE/SPRINT require P1–P10; both qualifyings only P1–P3.
        const top10Required = !isQualifyingSession(session.type);
        const positionDriverId = (
          externalId: string | null,
          required: boolean,
        ): string | null =>
          required
            ? requiredDriverId(externalId)
            : optionalDriverId(externalId);

        const values = {
          userId: user.id,
          sessionId: session.id,
          p1DriverId: requiredDriverId(picks.p1),
          p2DriverId: requiredDriverId(picks.p2),
          p3DriverId: requiredDriverId(picks.p3),
          p4DriverId: positionDriverId(picks.p4, top10Required),
          p5DriverId: positionDriverId(picks.p5, top10Required),
          p6DriverId: positionDriverId(picks.p6, top10Required),
          p7DriverId: positionDriverId(picks.p7, top10Required),
          p8DriverId: positionDriverId(picks.p8, top10Required),
          p9DriverId: positionDriverId(picks.p9, top10Required),
          p10DriverId: positionDriverId(picks.p10, top10Required),
          poleDriverId,
          fastestLapDriverId: optionalDriverId(picks.fastest_lap),
          dnfDriverId: optionalDriverId(picks.dnf),
        };

        await tx
          .insert(predictions)
          .values({
            ...values,
            submittedAtUtc: finalNow,
            updatedAtUtc: finalNow,
          })
          .onConflictDoUpdate({
            target: [predictions.userId, predictions.sessionId],
            set: {
              p1DriverId: values.p1DriverId,
              p2DriverId: values.p2DriverId,
              p3DriverId: values.p3DriverId,
              p4DriverId: values.p4DriverId,
              p5DriverId: values.p5DriverId,
              p6DriverId: values.p6DriverId,
              p7DriverId: values.p7DriverId,
              p8DriverId: values.p8DriverId,
              p9DriverId: values.p9DriverId,
              p10DriverId: values.p10DriverId,
              poleDriverId: values.poleDriverId,
              fastestLapDriverId: values.fastestLapDriverId,
              dnfDriverId: values.dnfDriverId,
              updatedAtUtc: finalNow,
            },
          });

        return { ok: true, savedAtUtc: finalNow.toISOString() };
      },
    );

    if (outcome.ok) {
      revalidatePath("/grid");
      revalidatePath("/gp");
    }

    return outcome;
  } catch (error) {
    console.error(
      "[grid] savePrediction failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}

const paddockInputSchema = z.object({
  sessionId: z.string().uuid(),
  duelDriverExternalId: z.string().min(1).max(64).nullable(),
  safetyCarDeployed: z.boolean().nullable(),
  dnfBucket: z.enum(PADDOCK_DNF_BUCKETS).nullable(),
});

const PADDOCK_RATE_LIMIT = {
  limit: 30,
  windowSeconds: 60,
} as const;

/**
 * V2 Lot A §2.1 — saves the three Paddock answers. Same lock rules as the
 * grid; every value is optional and can be cleared by clicking it again.
 */
export async function savePaddockPicksAction(input: {
  sessionId: string;
  duelDriverExternalId: string | null;
  safetyCarDeployed: boolean | null;
  dnfBucket: "0_1" | "2_3" | "4_PLUS" | null;
}): Promise<SavePaddockResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = paddockInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const db = getDb();
    const rate = await createDrizzleRateLimiter(db).consume({
      key: `paddock-picks:${user.id}`,
      ...PADDOCK_RATE_LIMIT,
      now: new Date(),
    });
    if (!rate.allowed) {
      return {
        ok: false,
        error: "RATE_LIMITED",
        retryAfterSeconds: rate.retryAfterSeconds,
      };
    }

    const outcome = await db.transaction(
      async (tx): Promise<SavePaddockResult> => {
        const [session] = await tx
          .select()
          .from(sessions)
          .where(eq(sessions.id, parsed.data.sessionId))
          .for("update");
        if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };

        const [grandPrix] = await tx
          .select({ seasonId: grandsPrix.seasonId })
          .from(grandsPrix)
          .where(eq(grandsPrix.id, session.grandPrixId))
          .limit(1);
        if (!grandPrix) return { ok: false, error: "SESSION_NOT_FOUND" };

        const [duel] =
          session.type === "RACE"
            ? await tx
                .select({
                  driverAId: paddockDuels.driverAId,
                  driverBId: paddockDuels.driverBId,
                })
                .from(paddockDuels)
                .where(eq(paddockDuels.sessionId, session.id))
                .limit(1)
            : [];

        let duelExternalIds: string[] | null = null;
        const duelDriverIdByExternal = new Map<string, string>();

        if (duel) {
          const duelDrivers = await tx
            .select({ id: drivers.id, externalId: drivers.externalId })
            .from(drivers)
            .where(
              and(
                eq(drivers.seasonId, grandPrix.seasonId),
                inArray(drivers.id, [duel.driverAId, duel.driverBId]),
              ),
            );
          duelExternalIds = duelDrivers.map((driver) => driver.externalId);
          for (const driver of duelDrivers) {
            duelDriverIdByExternal.set(driver.externalId, driver.id);
          }
        }

        const now = new Date();
        const validation = validatePaddockWrite({
          sessionType: session.type,
          timing: {
            status: session.status,
            lockAtUtc: session.lockAtUtc,
            startsAtUtc: session.startsAtUtc,
            endsAtUtc: session.endsAtUtc,
            liveEnabled: session.openf1SessionKey !== null,
          },
          oddsPublished: session.oddsPublishedAt !== null,
          duelDriverExternalIds: duelExternalIds,
          picks: {
            duelDriverExternalId: parsed.data.duelDriverExternalId,
            safetyCarDeployed: parsed.data.safetyCarDeployed,
            dnfBucket: parsed.data.dnfBucket,
          },
          now,
        });
        if (!validation.ok) {
          return { ok: false, error: validation.reason };
        }

        const finalNow = new Date();
        const finalCheck = checkPredictionWrite(
          {
            status: session.status,
            lockAtUtc: session.lockAtUtc,
            startsAtUtc: session.startsAtUtc,
            endsAtUtc: session.endsAtUtc,
            liveEnabled: session.openf1SessionKey !== null,
          },
          finalNow,
        );
        if (!finalCheck.writable) {
          return { ok: false, error: finalCheck.reason };
        }

        if (!hasAnyPaddockPick(validation.picks)) {
          await tx
            .delete(paddockPicks)
            .where(
              and(
                eq(paddockPicks.userId, user.id),
                eq(paddockPicks.sessionId, session.id),
              ),
            );
          return { ok: true, savedAtUtc: finalNow.toISOString() };
        }

        const duelDriverId = validation.picks.duelDriverExternalId
          ? (duelDriverIdByExternal.get(
              validation.picks.duelDriverExternalId,
            ) ?? null)
          : null;
        if (validation.picks.duelDriverExternalId && !duelDriverId) {
          return { ok: false, error: "INVALID_DUEL_DRIVER" };
        }

        await tx
          .insert(paddockPicks)
          .values({
            userId: user.id,
            sessionId: session.id,
            duelDriverId,
            safetyCarDeployed: validation.picks.safetyCarDeployed,
            dnfBucket: validation.picks.dnfBucket,
            submittedAtUtc: finalNow,
            updatedAtUtc: finalNow,
          })
          .onConflictDoUpdate({
            target: [paddockPicks.userId, paddockPicks.sessionId],
            set: {
              duelDriverId,
              safetyCarDeployed: validation.picks.safetyCarDeployed,
              dnfBucket: validation.picks.dnfBucket,
              updatedAtUtc: finalNow,
            },
          });

        return { ok: true, savedAtUtc: finalNow.toISOString() };
      },
    );

    if (outcome.ok) {
      revalidatePath("/grid");
      revalidatePath("/gp");
      revalidatePath("/games");
    }

    return outcome;
  } catch (error) {
    console.error(
      "[grid] savePaddockPicksAction failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}

const JOKER_RATE_LIMIT = {
  limit: 10,
  windowSeconds: 60,
} as const;

async function consumeJokerRateLimit(
  userId: string,
  action: "activate" | "deactivate" | "late-swap",
): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }> {
  const result = await createDrizzleRateLimiter(getDb()).consume({
    key: `joker-${action}:${userId}`,
    ...JOKER_RATE_LIMIT,
    now: new Date(),
  });
  return result.allowed
    ? { allowed: true }
    : { allowed: false, retryAfterSeconds: result.retryAfterSeconds };
}

function toJokerActionResult(
  result: Awaited<ReturnType<typeof activateJoker>>,
): JokerActionResult {
  if (result.ok) return { ok: true };
  return {
    ok: false,
    error: result.error === "SESSION_HAS_RESULT" ? "INTERNAL" : result.error,
  };
}

/**
 * V1.5 §3.1 — activation of a DRS/bouclier joker. All checks are replayed
 * inside the service transaction after locking the session and the joker row.
 */
export async function activateJokerAction(input: {
  sessionId: string;
  type: JokerType;
}): Promise<JokerActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = jokerInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const rate = await consumeJokerRateLimit(user.id, "activate");
    if (!rate.allowed) {
      return {
        ok: false,
        error: "RATE_LIMITED",
        retryAfterSeconds: rate.retryAfterSeconds,
      };
    }

    const result = await activateJoker({
      userId: user.id,
      sessionId: parsed.data.sessionId,
      type: parsed.data.type,
    });
    if (result.ok) {
      revalidatePath("/grid");
      revalidatePath("/gp");
      revalidatePath("/leagues");
    }
    return toJokerActionResult(result);
  } catch (error) {
    console.error(
      "[grid] activateJokerAction failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}

/** V1.5 §3.1 — cancellation is allowed only while the session is OPEN. */
export async function deactivateJokerAction(input: {
  sessionId: string;
  type: JokerType;
}): Promise<JokerActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = jokerInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const rate = await consumeJokerRateLimit(user.id, "deactivate");
    if (!rate.allowed) {
      return {
        ok: false,
        error: "RATE_LIMITED",
        retryAfterSeconds: rate.retryAfterSeconds,
      };
    }

    const result = await deactivateJoker({
      userId: user.id,
      sessionId: parsed.data.sessionId,
      type: parsed.data.type,
    });
    if (result.ok) {
      revalidatePath("/grid");
      revalidatePath("/gp");
      revalidatePath("/leagues");
    }
    return toJokerActionResult(result);
  } catch (error) {
    console.error(
      "[grid] deactivateJokerAction failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}

/**
 * V1.5 §3.3 — dedicated late-swap write path. The normal save action keeps
 * returning 409 after the lock; only this one may change the podium inside
 * `[lock_at_utc, start − 5 min]`.
 */
export async function applyLateSwapAction(input: {
  sessionId: string;
  slot: LateSwapSlot;
  newDriverExternalId: string;
}): Promise<LateSwapActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = lateSwapInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const rate = await consumeJokerRateLimit(user.id, "late-swap");
    if (!rate.allowed) {
      return {
        ok: false,
        error: "RATE_LIMITED",
        retryAfterSeconds: rate.retryAfterSeconds,
      };
    }

    const result = await applyLateSwap({
      userId: user.id,
      sessionId: parsed.data.sessionId,
      slot: parsed.data.slot,
      newDriverExternalId: parsed.data.newDriverExternalId,
    });

    if (result.ok) {
      revalidatePath("/grid");
      revalidatePath("/gp");
      revalidatePath("/leagues");
    }

    return result;
  } catch (error) {
    console.error(
      "[grid] applyLateSwapAction failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}
