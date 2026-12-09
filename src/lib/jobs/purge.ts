import { lt } from "drizzle-orm";

import { getDb } from "../db";
import { authChallenges, rateLimits } from "../db/schema";

const RATE_LIMIT_RETENTION_MS = 24 * 60 * 60 * 1000;

export type PurgeResult = { challenges: number; rateLimits: number };

/**
 * Housekeeping run with the daily calendar sync: expired OTP challenges and
 * rate-limit windows older than 24 h have no further use.
 */
export async function purgeExpiredAuthData(
  now: Date = new Date(),
): Promise<PurgeResult> {
  const db = getDb();

  const challenges = await db
    .delete(authChallenges)
    .where(lt(authChallenges.expiresAt, now))
    .returning({ id: authChallenges.id });

  const rateLimitCutoff = new Date(now.getTime() - RATE_LIMIT_RETENTION_MS);
  const limits = await db
    .delete(rateLimits)
    .where(lt(rateLimits.windowStart, rateLimitCutoff))
    .returning({ key: rateLimits.key });

  return { challenges: challenges.length, rateLimits: limits.length };
}
