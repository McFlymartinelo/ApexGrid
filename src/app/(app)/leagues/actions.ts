"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/current-user";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { getDb } from "@/lib/db";
import { leagueMembers, leagues, seasons } from "@/lib/db/schema";
import { getClientIp } from "@/lib/http/client-ip";
import {
  generateInviteCode,
  isValidInviteCode,
  normalizeInviteCode,
} from "@/lib/invite-code";
import type { LeagueActionResult } from "@/lib/league-types";

const CREATE_PER_HOUR = 10;
const CREATE_PER_IP_PER_HOUR = 30;
const JOIN_PER_HOUR = 10;
const JOIN_PER_IP_PER_HOUR = 30;

const createSchema = z.object({
  name: z.string().trim().min(2).max(48),
});

const joinSchema = z.object({
  code: z.string().min(1).max(64),
});

async function rateLimited(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ retryAfterSeconds: number } | null> {
  const result = await createDrizzleRateLimiter(getDb()).consume({
    key,
    limit,
    windowSeconds,
    now: new Date(),
  });
  return result.allowed
    ? null
    : { retryAfterSeconds: result.retryAfterSeconds };
}

/**
 * Creates a league in the active season, adds the owner as a member and
 * retries on the very unlikely invite-code collision.
 */
export async function createLeague(input: {
  name: string;
}): Promise<LeagueActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const db = getDb();

    const [season] = await db
      .select({ id: seasons.id })
      .from(seasons)
      .where(eq(seasons.isActive, true))
      .limit(1);

    if (!season) return { ok: false, error: "NO_ACTIVE_SEASON" };

    const ip = getClientIp(await headers());
    const userLimit = await rateLimited(
      `league:create:user:${user.id}`,
      CREATE_PER_HOUR,
      3600,
    );
    if (userLimit) {
      return {
        ok: false,
        error: "RATE_LIMITED",
        retryAfterSeconds: userLimit.retryAfterSeconds,
      };
    }
    const ipLimit = await rateLimited(
      `league:create:ip:${ip}`,
      CREATE_PER_IP_PER_HOUR,
      3600,
    );
    if (ipLimit) {
      return {
        ok: false,
        error: "RATE_LIMITED",
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      };
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const inviteCode = generateInviteCode();

      const created = await db.transaction(async (tx) => {
        const [league] = await tx
          .insert(leagues)
          .values({
            ownerId: user.id,
            seasonId: season.id,
            name: parsed.data.name,
            inviteCode,
          })
          .onConflictDoNothing({ target: leagues.inviteCode })
          .returning({ id: leagues.id, inviteCode: leagues.inviteCode });

        if (!league) return null;

        await tx
          .insert(leagueMembers)
          .values({ leagueId: league.id, userId: user.id })
          .onConflictDoNothing();

        return league;
      });

      if (created) {
        revalidatePath("/leagues");
        return {
          ok: true,
          leagueId: created.id,
          inviteCode: created.inviteCode,
        };
      }
    }

    return { ok: false, error: "INTERNAL" };
  } catch (error) {
    console.error(
      "[leagues] createLeague failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}

/** Joins a league by its 8-character invite code, with rate limiting. */
export async function joinLeague(input: {
  code: string;
}): Promise<LeagueActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = joinSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_CODE" };

  const code = normalizeInviteCode(parsed.data.code);
  if (!isValidInviteCode(code)) {
    return { ok: false, error: "INVALID_CODE" };
  }

  try {
    const db = getDb();

    const [season] = await db
      .select({ id: seasons.id })
      .from(seasons)
      .where(eq(seasons.isActive, true))
      .limit(1);

    if (!season) return { ok: false, error: "NO_ACTIVE_SEASON" };

    const ip = getClientIp(await headers());
    const userLimit = await rateLimited(
      `league:join:user:${user.id}`,
      JOIN_PER_HOUR,
      3600,
    );
    if (userLimit) {
      return {
        ok: false,
        error: "RATE_LIMITED",
        retryAfterSeconds: userLimit.retryAfterSeconds,
      };
    }
    const ipLimit = await rateLimited(
      `league:join:ip:${ip}`,
      JOIN_PER_IP_PER_HOUR,
      3600,
    );
    if (ipLimit) {
      return {
        ok: false,
        error: "RATE_LIMITED",
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      };
    }

    const [league] = await db
      .select({ id: leagues.id })
      .from(leagues)
      .where(
        and(
          eq(leagues.inviteCode, code),
          eq(leagues.seasonId, season.id),
        ),
      )
      .limit(1);

    if (!league) return { ok: false, error: "INVALID_CODE" };

    await db
      .insert(leagueMembers)
      .values({ leagueId: league.id, userId: user.id })
      .onConflictDoNothing();

    revalidatePath("/leagues");

    return { ok: true, leagueId: league.id, inviteCode: code };
  } catch (error) {
    console.error(
      "[leagues] joinLeague failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}
