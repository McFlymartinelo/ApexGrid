"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/current-user";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import {
  answerChallenge,
  cancelChallenge,
  createChallenge,
  type ChallengeWriteResult,
} from "@/lib/challenges-service";
import { getDb } from "@/lib/db";

const CHALLENGE_RATE_LIMIT = { limit: 30, windowSeconds: 60 } as const;

const createChallengeSchema = z.object({
  sessionId: z.string().uuid(),
  opponentId: z.string().uuid(),
  driverExternalId: z.string().min(1).max(64),
  message: z.string().max(80).nullable().optional(),
});

const answerChallengeSchema = z.object({
  challengeId: z.string().uuid(),
  driverExternalId: z.string().min(1).max(64),
});

const cancelChallengeSchema = z.object({ challengeId: z.string().uuid() });

async function rateLimit(userId: string) {
  const db = getDb();
  const result = await createDrizzleRateLimiter(db).consume({
    key: `games-challenge:${userId}`,
    ...CHALLENGE_RATE_LIMIT,
    now: new Date(),
  });
  return result.allowed;
}

/** Sends a challenge: pick your driver, your opponent picks theirs. */
export async function createChallengeAction(
  input: z.input<typeof createChallengeSchema>,
): Promise<ChallengeWriteResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = createChallengeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    if (!(await rateLimit(user.id))) {
      return { ok: false, error: "RATE_LIMITED" };
    }

    const result = await createChallenge({
      userId: user.id,
      sessionId: parsed.data.sessionId,
      opponentId: parsed.data.opponentId,
      driverExternalId: parsed.data.driverExternalId,
      message: parsed.data.message ?? null,
    });
    if (result.ok) revalidatePath("/games");
    return result;
  } catch (error) {
    console.error(
      "[games] createChallengeAction failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}

/** Accepts a challenge by picking a different driver. */
export async function answerChallengeAction(
  input: z.input<typeof answerChallengeSchema>,
): Promise<ChallengeWriteResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = answerChallengeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    if (!(await rateLimit(user.id))) {
      return { ok: false, error: "RATE_LIMITED" };
    }

    const result = await answerChallenge({
      userId: user.id,
      challengeId: parsed.data.challengeId,
      driverExternalId: parsed.data.driverExternalId,
    });
    if (result.ok) revalidatePath("/games");
    return result;
  } catch (error) {
    console.error(
      "[games] answerChallengeAction failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}

/** Withdraws (or declines) a challenge that has not been answered yet. */
export async function cancelChallengeAction(
  input: z.input<typeof cancelChallengeSchema>,
): Promise<ChallengeWriteResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = cancelChallengeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    if (!(await rateLimit(user.id))) {
      return { ok: false, error: "RATE_LIMITED" };
    }

    const result = await cancelChallenge({
      userId: user.id,
      challengeId: parsed.data.challengeId,
    });
    if (result.ok) revalidatePath("/games");
    return result;
  } catch (error) {
    console.error(
      "[games] cancelChallengeAction failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}
