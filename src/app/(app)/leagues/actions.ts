"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/current-user";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { getDb } from "@/lib/db";
import {
  grandsPrix,
  leagueMembers,
  leagueTeamMembers,
  leagueTeams,
  leagues,
  seasons,
  sessionScores,
  sessions,
  users,
} from "@/lib/db/schema";
import { getClientIp } from "@/lib/http/client-ip";
import {
  generateInviteCode,
  isValidInviteCode,
  normalizeInviteCode,
} from "@/lib/invite-code";
import type {
  LeagueActionResult,
  LeagueTeamsActionResult,
  TeamsBalanceResult,
} from "@/lib/league-types";
import {
  buildBalancedTeams,
  canEditLeagueTeams,
  computeMemberTotals,
  validateTeamDraft,
} from "@/lib/teams";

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

/* -------------------------------------------------------------------------- */
/* V2 Lot B — teams                                                           */
/* -------------------------------------------------------------------------- */

const teamDraftSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(48),
  memberUserIds: z.array(z.string().uuid()).min(1).max(3),
});

const saveTeamsSchema = z.object({
  leagueId: z.string().uuid(),
  teams: z.array(teamDraftSchema).max(50),
});

const TEAM_SAVE_PER_MINUTE = 30;
const TEAM_PREVIEW_PER_MINUTE = 20;

async function leagueSessions(leagueSeasonId: string) {
  const db = getDb();
  return db
    .select({
      status: sessions.status,
      lockAtUtc: sessions.lockAtUtc,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(eq(grandsPrix.seasonId, leagueSeasonId));
}

/**
 * Replaces the league's teams in one transaction: create, rename, assign and
 * delete are all expressed as the desired final state. The owner and the
 * in-progress window are re-checked after locking the league row.
 */
export async function saveLeagueTeamsAction(input: {
  leagueId: string;
  teams: {
    id?: string;
    name: string;
    memberUserIds: string[];
  }[];
}): Promise<LeagueTeamsActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = saveTeamsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const db = getDb();
    const limit = await rateLimited(
      `league:teams:save:${user.id}`,
      TEAM_SAVE_PER_MINUTE,
      60,
    );
    if (limit) {
      return {
        ok: false,
        error: "RATE_LIMITED",
        retryAfterSeconds: limit.retryAfterSeconds,
      };
    }

    const outcome = await db.transaction(
      async (tx): Promise<LeagueTeamsActionResult> => {
        const [league] = await tx
          .select({
            id: leagues.id,
            ownerId: leagues.ownerId,
            seasonId: leagues.seasonId,
          })
          .from(leagues)
          .where(eq(leagues.id, parsed.data.leagueId))
          .for("update");
        if (!league) return { ok: false, error: "LEAGUE_NOT_FOUND" };
        if (league.ownerId !== user.id) {
          return {
            ok: false,
            error: "NOT_OWNER",
            message: "Seul le propriétaire peut gérer les équipes.",
          };
        }

        const [sessionRows, memberRows, existingRows] = await Promise.all([
          tx
            .select({
              status: sessions.status,
              lockAtUtc: sessions.lockAtUtc,
            })
            .from(sessions)
            .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
            .where(eq(grandsPrix.seasonId, league.seasonId)),
          tx
            .select({ userId: leagueMembers.userId })
            .from(leagueMembers)
            .where(eq(leagueMembers.leagueId, league.id)),
          tx
            .select({ id: leagueTeams.id })
            .from(leagueTeams)
            .where(eq(leagueTeams.leagueId, league.id)),
        ]);

        const management = canEditLeagueTeams(sessionRows, new Date());
        if (!management.editable) {
          return {
            ok: false,
            error: "SESSION_IN_PROGRESS",
            message:
              "Gestion verrouillée pendant une séance en cours (LOCKED/LIVE/PROVISIONAL).",
          };
        }

        const validation = validateTeamDraft({
          teams: parsed.data.teams,
          leagueMemberIds: new Set(memberRows.map((row) => row.userId)),
        });
        if (!validation.ok) {
          return {
            ok: false,
            error: validation.reason,
            message: validation.message,
          };
        }

        const existingIds = new Set(existingRows.map((row) => row.id));
        for (const draft of validation.teams) {
          if (draft.id && !existingIds.has(draft.id)) {
            return {
              ok: false,
              error: "UNKNOWN_TEAM",
              message: "Une équipe n'appartient pas à cette ligue.",
            };
          }
        }

        const keptIds = new Set(
          validation.teams
            .map((draft) => draft.id)
            .filter((id): id is string => Boolean(id)),
        );
        const removedIds = existingRows
          .filter((row) => !keptIds.has(row.id))
          .map((row) => row.id);

        await tx
          .delete(leagueTeamMembers)
          .where(eq(leagueTeamMembers.leagueId, league.id));
        if (removedIds.length > 0) {
          await tx
            .delete(leagueTeams)
            .where(inArray(leagueTeams.id, removedIds));
        }

        // Phase 1: temporary names allow two teams to swap names without a
        // transient unique-index conflict.
        for (const draft of validation.teams) {
          if (draft.id) {
            await tx
              .update(leagueTeams)
              .set({ name: `tmp:${draft.id}` })
              .where(eq(leagueTeams.id, draft.id));
          }
        }

        // Phase 2: final names, then members.
        for (const draft of validation.teams) {
          let teamId = draft.id;
          if (teamId) {
            await tx
              .update(leagueTeams)
              .set({ name: draft.name })
              .where(eq(leagueTeams.id, teamId));
          } else {
            const [created] = await tx
              .insert(leagueTeams)
              .values({ leagueId: league.id, name: draft.name })
              .returning({ id: leagueTeams.id });
            if (!created) throw new Error("Team insert returned no row.");
            teamId = created.id;
          }

          await tx.insert(leagueTeamMembers).values(
            draft.memberUserIds.map((userId) => ({
              teamId,
              leagueId: league.id,
              userId,
            })),
          );
        }

        return {
          ok: true,
          message: `${validation.teams.length} équipe(s) enregistrée(s).`,
        };
      },
    );

    if (outcome.ok) revalidatePath("/leagues");
    return outcome;
  } catch (error) {
    console.error(
      "[leagues] saveLeagueTeamsAction failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}

/**
 * Read-only preview: pairs the best-ranked member with the worst-ranked one.
 * Nothing is written; the owner can edit the proposal before saving.
 */
export async function autoBalanceTeamsAction(
  leagueId: string,
): Promise<TeamsBalanceResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  if (!z.string().uuid().safeParse(leagueId).success) {
    return { ok: false, error: "INVALID_INPUT" };
  }

  try {
    const db = getDb();
    const limit = await rateLimited(
      `league:teams:preview:${user.id}`,
      TEAM_PREVIEW_PER_MINUTE,
      60,
    );
    if (limit) {
      return {
        ok: false,
        error: "RATE_LIMITED",
        retryAfterSeconds: limit.retryAfterSeconds,
      };
    }

    const [league] = await db
      .select({
        id: leagues.id,
        ownerId: leagues.ownerId,
        seasonId: leagues.seasonId,
      })
      .from(leagues)
      .where(eq(leagues.id, leagueId))
      .limit(1);
    if (!league) return { ok: false, error: "LEAGUE_NOT_FOUND" };
    if (league.ownerId !== user.id) {
      return {
        ok: false,
        error: "NOT_OWNER",
        message: "Seul le propriétaire peut équilibrer les équipes.",
      };
    }

    const sessionRows = await leagueSessions(league.seasonId);
    const management = canEditLeagueTeams(sessionRows, new Date());
    if (!management.editable) {
      return {
        ok: false,
        error: "SESSION_IN_PROGRESS",
        message:
          "Gestion verrouillée pendant une séance en cours (LOCKED/LIVE/PROVISIONAL).",
      };
    }

    const memberRows = await db
      .select({
        userId: leagueMembers.userId,
        displayName: users.displayName,
        avatarSeed: users.avatarSeed,
      })
      .from(leagueMembers)
      .innerJoin(users, eq(users.id, leagueMembers.userId))
      .where(eq(leagueMembers.leagueId, league.id));

    const memberIds = memberRows.map((row) => row.userId);
    const scoreRows =
      memberIds.length === 0
        ? []
        : await db
            .select({
              userId: sessionScores.userId,
              points: sessionScores.pointsAwarded,
              status: sessionScores.status,
            })
            .from(sessionScores)
            .innerJoin(sessions, eq(sessionScores.sessionId, sessions.id))
            .innerJoin(
              grandsPrix,
              eq(sessions.grandPrixId, grandsPrix.id),
            )
            .where(
              and(
                inArray(sessionScores.userId, memberIds),
                eq(grandsPrix.seasonId, league.seasonId),
              ),
            );

    const totals = computeMemberTotals(scoreRows);
    const groups = buildBalancedTeams(
      memberRows.map((member) => ({
        userId: member.userId,
        displayName: member.displayName,
        points: totals.get(member.userId) ?? 0,
      })),
    );
    const memberById = new Map(
      memberRows.map((member) => [member.userId, member]),
    );

    return {
      ok: true,
      proposals: groups.map((group, index) => ({
        name: `Équipe ${index + 1}`,
        memberUserIds: group,
        members: group.map((userId) => ({
          userId,
          displayName: memberById.get(userId)?.displayName ?? "Membre",
          avatarSeed: memberById.get(userId)?.avatarSeed ?? "?",
          points: totals.get(userId) ?? 0,
        })),
      })),
    };
  } catch (error) {
    console.error(
      "[leagues] autoBalanceTeamsAction failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { ok: false, error: "INTERNAL" };
  }
}
