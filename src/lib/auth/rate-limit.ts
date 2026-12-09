import { createHash } from "node:crypto";

import { sql } from "drizzle-orm";

import type { Database } from "../db";
import { rateLimits } from "../db/schema";
import type {
  RateLimiter,
  RateLimitRequest,
  RateLimitResult,
} from "./types";

export type RateLimitPolicy = {
  limit: number;
  windowSeconds: number;
};

/**
 * Frozen policies. They are deliberately low enough to stop OTP spam and
 * invitation brute force, high enough for a normal retry.
 */
export const AUTH_RATE_LIMITS = {
  requestPerEmail: { limit: 5, windowSeconds: 10 * 60 },
  requestPerIp: { limit: 20, windowSeconds: 10 * 60 },
  verifyPerEmail: { limit: 10, windowSeconds: 10 * 60 },
  verifyPerIp: { limit: 30, windowSeconds: 10 * 60 },
  signupPerIp: { limit: 20, windowSeconds: 60 * 60 },
} as const satisfies Record<string, RateLimitPolicy>;

/** Opaque key: the e-mail itself is never written to `rate_limits`. */
export function emailRateLimitKey(email: string): string {
  return createHash("sha256").update(email).digest("hex").slice(0, 32);
}

/** Start of the fixed window containing `now`. */
export function getWindowStart(now: Date, windowSeconds: number): Date {
  if (!Number.isInteger(windowSeconds) || windowSeconds <= 0) {
    throw new Error(`Invalid rate-limit window: ${windowSeconds}`);
  }
  const windowMs = windowSeconds * 1000;
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}

export function getRetryAfterSeconds(
  now: Date,
  windowStart: Date,
  windowSeconds: number,
): number {
  const end = windowStart.getTime() + windowSeconds * 1000;
  return Math.max(1, Math.ceil((end - now.getTime()) / 1000));
}

/**
 * Atomic fixed-window counter in PostgreSQL:
 *   INSERT … ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1
 * A denied request still increments the counter, which is harmless.
 */
export function createDrizzleRateLimiter(db: Database): RateLimiter {
  return {
    async consume(input: RateLimitRequest): Promise<RateLimitResult> {
      const windowStart = getWindowStart(input.now, input.windowSeconds);

      const [row] = await db
        .insert(rateLimits)
        .values({ key: input.key, windowStart, count: 1 })
        .onConflictDoUpdate({
          target: [rateLimits.key, rateLimits.windowStart],
          set: { count: sql`${rateLimits.count} + 1` },
        })
        .returning({ count: rateLimits.count });

      const count = row?.count ?? 1;
      const allowed = count <= input.limit;

      return {
        allowed,
        retryAfterSeconds: allowed
          ? 0
          : getRetryAfterSeconds(input.now, windowStart, input.windowSeconds),
      };
    },
  };
}
