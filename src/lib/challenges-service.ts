import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";

import { getDb } from "./db";
import {
  drivers,
  gameChallenges,
  grandsPrix,
  leagueMembers,
  seasons,
  sessionResults,
  sessions,
  users,
} from "./db/schema";
import { buildOfficialSessionResult } from "./classification";
import type { SessionStatus } from "./domain";
import { parseStoredResultPayload } from "./results/types";
import { checkPredictionWrite, getEffectiveStatus } from "./session-status";
import {
  MAX_OPEN_CHALLENGES,
  challengeUiState,
  countRecord,
  normalizeChallengeMessage,
  resolveChallengeOutcome,
  type ChallengeDirection,
  type ChallengeRecord,
  type ChallengeUiState,
} from "./challenges";

type Db = ReturnType<typeof getDb>;

export type ChallengePlayerView = {
  userId: string;
  displayName: string;
  avatarSeed: string;
  avatarColor: string | null;
  avatarVersion: number | null;
};

export type ChallengeDriverView = {
  id: string;
  externalId: string;
  code: string;
  fullName: string;
  teamName: string;
  teamColorHex: string;
};

export type ChallengeCardView = {
  id: string;
  direction: ChallengeDirection;
  state: ChallengeUiState;
  opponent: ChallengePlayerView;
  myDriver: ChallengeDriverView | null;
  theirDriver: ChallengeDriverView | null;
  myPosition: number | null;
  theirPosition: number | null;
  message: string | null;
  createdAtUtc: string;
};

export type ChallengesView = {
  grandPrixName: string;
  round: number;
  sessionId: string;
  lockAtUtc: string;
  status: SessionStatus;
  /** True while the race is OPEN and before its lock: challenges can be sent. */
  canPlay: boolean;
  opponents: ChallengePlayerView[];
  drivers: ChallengeDriverView[];
  cards: ChallengeCardView[];
  record: ChallengeRecord;
};

type RaceRow = {
  sessionId: string;
  status: SessionStatus;
  lockAtUtc: Date;
  startsAtUtc: Date;
  endsAtUtc: Date;
  liveEnabled: boolean;
  grandPrixId: string;
  grandPrixName: string;
  round: number;
  seasonId: string;
};

async function loadSeasonRaces(db: Db, seasonId: string): Promise<RaceRow[]> {
  return db
    .select({
      sessionId: sessions.id,
      status: sessions.status,
      lockAtUtc: sessions.lockAtUtc,
      startsAtUtc: sessions.startsAtUtc,
      endsAtUtc: sessions.endsAtUtc,
      liveEnabled: sessions.openf1SessionKey,
      grandPrixId: grandsPrix.id,
      grandPrixName: grandsPrix.name,
      round: grandsPrix.round,
      seasonId: grandsPrix.seasonId,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(grandsPrix.id, sessions.grandPrixId))
    .where(and(eq(grandsPrix.seasonId, seasonId), eq(sessions.type, "RACE")))
    .orderBy(asc(sessions.startsAtUtc))
    .then((rows) =>
      rows.map((row) => ({
        ...row,
        liveEnabled: row.liveEnabled !== null,
      })),
    );
}

/**
 * The weekend the Jeux page talks about: the first race whose result is not
 * frozen yet, otherwise the latest one (so late joiners still see the outcome
 * of the last duel).
 */
function pickTargetRace(races: readonly RaceRow[]): RaceRow | null {
  if (races.length === 0) return null;
  const upcoming = races.find((race) => race.status !== "FINAL");
  return upcoming ?? races[races.length - 1]!;
}

async function loadSharedOpponents(
  db: Db,
  userId: string,
): Promise<ChallengePlayerView[]> {
  const memberships = await db
    .select({ leagueId: leagueMembers.leagueId })
    .from(leagueMembers)
    .where(eq(leagueMembers.userId, userId));
  if (memberships.length === 0) return [];

  const rows = await db
    .select({
      userId: users.id,
      displayName: users.displayName,
      avatarSeed: users.avatarSeed,
      avatarColor: users.avatarColor,
      avatarUpdatedAt: users.avatarUpdatedAt,
    })
    .from(leagueMembers)
    .innerJoin(users, eq(users.id, leagueMembers.userId))
    .where(
      inArray(
        leagueMembers.leagueId,
        memberships.map((membership) => membership.leagueId),
      ),
    );

  const seen = new Set<string>();
  const opponents: ChallengePlayerView[] = [];
  for (const row of rows) {
    if (row.userId === userId || seen.has(row.userId)) continue;
    seen.add(row.userId);
    opponents.push({
      userId: row.userId,
      displayName: row.displayName,
      avatarSeed: row.avatarSeed,
      avatarColor: row.avatarColor,
      avatarVersion: row.avatarUpdatedAt?.getTime() ?? null,
    });
  }
  return opponents.sort((a, b) => a.displayName.localeCompare(b.displayName, "fr"));
}

async function loadOfficialOutcome(
  db: Db,
  race: RaceRow,
): Promise<{
  positionsByDriver: Record<string, number | null>;
  categoriesByDriver: Record<string, "FINISHER" | "DSQ" | "DNS" | "DNF">;
} | null> {
  if (race.status !== "PROVISIONAL" && race.status !== "FINAL") return null;

  const [stored] = await db
    .select({ payloadJson: sessionResults.payloadJson })
    .from(sessionResults)
    .where(eq(sessionResults.sessionId, race.sessionId))
    .orderBy(desc(sessionResults.fetchedAt))
    .limit(1);
  if (!stored) return null;

  const payload = parseStoredResultPayload(stored.payloadJson);
  if (!payload) return null;

  const official = buildOfficialSessionResult({
    sessionType: payload.sessionType,
    rows: payload.rows,
    poleDriverExternalId: payload.poleDriverExternalId,
    fastestLapDataAvailable: payload.fastestLapDataAvailable,
  });

  return {
    positionsByDriver: official.positionsByDriver,
    categoriesByDriver: official.categoriesByDriver,
  };
}

export async function getChallengesView(
  userId: string,
  now: Date = new Date(),
  options: { sessionId?: string } = {},
): Promise<ChallengesView | null> {
  const db = getDb();

  const [season] = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  if (!season) return null;

  const races = await loadSeasonRaces(db, season.id);
  const race = options.sessionId
    ? (races.find((item) => item.sessionId === options.sessionId) ?? null)
    : pickTargetRace(races);
  if (!race) return null;

  const [driverRows, opponents, challengeRows, official] = await Promise.all([
    db
      .select({
        id: drivers.id,
        externalId: drivers.externalId,
        code: drivers.code,
        fullName: drivers.fullName,
        teamName: drivers.teamName,
        teamColorHex: drivers.teamColorHex,
      })
      .from(drivers)
      .where(and(eq(drivers.seasonId, season.id), eq(drivers.isActive, true)))
      .orderBy(asc(drivers.fullName)),
    loadSharedOpponents(db, userId),
    db
      .select({
        id: gameChallenges.id,
        challengerId: gameChallenges.challengerId,
        opponentId: gameChallenges.opponentId,
        challengerDriverId: gameChallenges.challengerDriverId,
        opponentDriverId: gameChallenges.opponentDriverId,
        message: gameChallenges.message,
        createdAt: gameChallenges.createdAt,
      })
      .from(gameChallenges)
      .innerJoin(users, eq(users.id, gameChallenges.opponentId))
      .where(
        and(
          eq(gameChallenges.sessionId, race.sessionId),
          or(
            eq(gameChallenges.challengerId, userId),
            eq(gameChallenges.opponentId, userId),
          ),
        ),
      )
      .orderBy(desc(gameChallenges.createdAt)),
    loadOfficialOutcome(db, race),
  ]);

  // The join above resolves the opponent name; the challenger name is needed
  // for received cards, so load both participants in one pass.
  const participants = new Map<string, ChallengePlayerView>();
  for (const opponent of opponents) participants.set(opponent.userId, opponent);

  const missingIds = new Set<string>();
  for (const row of challengeRows) {
    if (row.challengerId !== userId) missingIds.add(row.challengerId);
    if (row.opponentId !== userId) missingIds.add(row.opponentId);
  }
  const missing = [...missingIds].filter((id) => !participants.has(id));
  if (missing.length > 0) {
    const rows = await db
      .select({
        userId: users.id,
        displayName: users.displayName,
        avatarSeed: users.avatarSeed,
        avatarColor: users.avatarColor,
        avatarUpdatedAt: users.avatarUpdatedAt,
      })
      .from(users)
      .where(inArray(users.id, missing));
    for (const row of rows) {
      participants.set(row.userId, {
        userId: row.userId,
        displayName: row.displayName,
        avatarSeed: row.avatarSeed,
        avatarColor: row.avatarColor,
        avatarVersion: row.avatarUpdatedAt?.getTime() ?? null,
      });
    }
  }

  const driverByExternal = new Map(driverRows.map((d) => [d.externalId, d]));
  const driverById = new Map(driverRows.map((d) => [d.id, d]));

  const status = getEffectiveStatus(race, now);
  const canPlay = checkPredictionWrite(race, now).writable;

  const cards: ChallengeCardView[] = [];
  for (const row of challengeRows) {
    const direction: ChallengeDirection =
      row.challengerId === userId ? "SENT" : "RECEIVED";
    const opponentId = direction === "SENT" ? row.opponentId : row.challengerId;
    const opponent = participants.get(opponentId);
    if (!opponent) continue;

    const myDriverRow =
      direction === "SENT"
        ? driverById.get(row.challengerDriverId)
        : row.opponentDriverId
          ? driverById.get(row.opponentDriverId)
          : null;
    const theirDriverRow =
      direction === "SENT"
        ? row.opponentDriverId
          ? driverById.get(row.opponentDriverId)
          : null
        : driverById.get(row.challengerDriverId);

    const challengerDriver = driverById.get(row.challengerDriverId) ?? null;
    const opponentDriver = row.opponentDriverId
      ? (driverById.get(row.opponentDriverId) ?? null)
      : null;

    const outcome =
      challengerDriver && opponentDriver && official
        ? resolveChallengeOutcome({
            challengerDriverExternalId: challengerDriver.externalId,
            opponentDriverExternalId: opponentDriver.externalId,
            positionsByDriver: official.positionsByDriver,
            categoriesByDriver: official.categoriesByDriver,
          })
        : "PENDING";

    const state = challengeUiState({
      direction,
      outcome,
      bothPicked: opponentDriver !== null,
      locked: !canPlay,
    });
    const settled = state === "WON" || state === "LOST" || state === "DRAW";

    cards.push({
      id: row.id,
      direction,
      state,
      opponent,
      myDriver: myDriverRow
        ? (driverByExternal.get(myDriverRow.externalId) ?? null)
        : null,
      theirDriver: theirDriverRow
        ? (driverByExternal.get(theirDriverRow.externalId) ?? null)
        : null,
      myPosition:
        settled && myDriverRow
          ? (official?.positionsByDriver[myDriverRow.externalId] ?? null)
          : null,
      theirPosition:
        settled && theirDriverRow
          ? (official?.positionsByDriver[theirDriverRow.externalId] ?? null)
          : null,
      message: row.message,
      createdAtUtc: row.createdAt.toISOString(),
    });
  }

  return {
    grandPrixName: race.grandPrixName,
    round: race.round,
    sessionId: race.sessionId,
    lockAtUtc: race.lockAtUtc.toISOString(),
    status,
    canPlay,
    opponents,
    drivers: driverRows,
    cards,
    record: countRecord(cards.map((card) => card.state)),
  };
}

export type ChallengeWriteError =
  | "UNAUTHENTICATED"
  | "INVALID_INPUT"
  | "NO_ACTIVE_SEASON"
  | "RACE_NOT_FOUND"
  | "NOT_RACE"
  | "STATUS_NOT_OPEN"
  | "LOCK_TIME_REACHED"
  | "NOT_LEAGUE_MEMBER"
  | "INVALID_DRIVER"
  | "SAME_DRIVER"
  | "ALREADY_EXISTS"
  | "TOO_MANY_OPEN_CHALLENGES"
  | "CHALLENGE_NOT_FOUND"
  | "NOT_YOUR_CHALLENGE"
  | "ALREADY_ANSWERED"
  | "CANNOT_CANCEL"
  | "RATE_LIMITED"
  | "INTERNAL";

export type ChallengeWriteResult =
  | { ok: true }
  | { ok: false; error: ChallengeWriteError };

type WritableSession = {
  id: string;
  type: string;
  status: "OPEN" | "LOCKED" | "LIVE" | "PROVISIONAL" | "FINAL";
  lockAtUtc: Date;
  startsAtUtc: Date;
  endsAtUtc: Date;
  liveEnabled: boolean;
  seasonId: string;
};

async function loadWritableSession(
  db: Db,
  sessionId: string,
): Promise<WritableSession | null> {
  const [row] = await db
    .select({
      id: sessions.id,
      type: sessions.type,
      status: sessions.status,
      lockAtUtc: sessions.lockAtUtc,
      startsAtUtc: sessions.startsAtUtc,
      endsAtUtc: sessions.endsAtUtc,
      liveEnabled: sessions.openf1SessionKey,
      seasonId: grandsPrix.seasonId,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(grandsPrix.id, sessions.grandPrixId))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!row) return null;
  return { ...row, liveEnabled: row.liveEnabled !== null };
}

async function isActiveDriver(
  db: Db,
  seasonId: string,
  driverExternalId: string,
): Promise<{ id: string; externalId: string } | null> {
  const [row] = await db
    .select({ id: drivers.id, externalId: drivers.externalId })
    .from(drivers)
    .where(
      and(
        eq(drivers.seasonId, seasonId),
        eq(drivers.externalId, driverExternalId),
        eq(drivers.isActive, true),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function createChallenge(input: {
  userId: string;
  sessionId: string;
  opponentId: string;
  driverExternalId: string;
  message?: string | null;
  now?: Date;
}): Promise<ChallengeWriteResult> {
  const db = getDb();
  const now = input.now ?? new Date();

  if (input.opponentId === input.userId) return { ok: false, error: "INVALID_INPUT" };

  const session = await loadWritableSession(db, input.sessionId);
  if (!session) return { ok: false, error: "RACE_NOT_FOUND" };
  if (session.type !== "RACE") return { ok: false, error: "NOT_RACE" };

  const [season] = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(and(eq(seasons.id, session.seasonId), eq(seasons.isActive, true)))
    .limit(1);
  if (!season) return { ok: false, error: "NO_ACTIVE_SEASON" };

  const writable = checkPredictionWrite(session, now);
  if (!writable.writable) {
    return {
      ok: false,
      error:
        writable.reason === "LOCK_TIME_REACHED"
          ? "LOCK_TIME_REACHED"
          : "STATUS_NOT_OPEN",
    };
  }

  const sharedLeague = await db
    .select({ leagueId: leagueMembers.leagueId })
    .from(leagueMembers)
    .where(eq(leagueMembers.userId, input.userId));
  if (sharedLeague.length === 0) return { ok: false, error: "NOT_LEAGUE_MEMBER" };

  const [opponentMembership] = await db
    .select({ leagueId: leagueMembers.leagueId })
    .from(leagueMembers)
    .where(
      and(
        eq(leagueMembers.userId, input.opponentId),
        inArray(
          leagueMembers.leagueId,
          sharedLeague.map((membership) => membership.leagueId),
        ),
      ),
    )
    .limit(1);
  if (!opponentMembership) return { ok: false, error: "NOT_LEAGUE_MEMBER" };

  const driver = await isActiveDriver(db, session.seasonId, input.driverExternalId);
  if (!driver) return { ok: false, error: "INVALID_DRIVER" };

  const [openCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(gameChallenges)
    .where(
      and(
        eq(gameChallenges.sessionId, session.id),
        eq(gameChallenges.challengerId, input.userId),
      ),
    );
  if ((openCount?.count ?? 0) >= MAX_OPEN_CHALLENGES) {
    return { ok: false, error: "TOO_MANY_OPEN_CHALLENGES" };
  }

  const inserted = await db
    .insert(gameChallenges)
    .values({
      sessionId: session.id,
      challengerId: input.userId,
      opponentId: input.opponentId,
      challengerDriverId: driver.id,
      message: normalizeChallengeMessage(input.message ?? null),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({
      target: [
        gameChallenges.sessionId,
        gameChallenges.challengerId,
        gameChallenges.opponentId,
      ],
    })
    .returning({ id: gameChallenges.id });

  if (inserted.length === 0) return { ok: false, error: "ALREADY_EXISTS" };
  return { ok: true };
}

export async function answerChallenge(input: {
  userId: string;
  challengeId: string;
  driverExternalId: string;
  now?: Date;
}): Promise<ChallengeWriteResult> {
  const db = getDb();
  const now = input.now ?? new Date();

  const [challenge] = await db
    .select()
    .from(gameChallenges)
    .where(eq(gameChallenges.id, input.challengeId))
    .limit(1);
  if (!challenge) return { ok: false, error: "CHALLENGE_NOT_FOUND" };
  if (challenge.opponentId !== input.userId) {
    return { ok: false, error: "NOT_YOUR_CHALLENGE" };
  }
  if (challenge.opponentDriverId !== null) {
    return { ok: false, error: "ALREADY_ANSWERED" };
  }

  const session = await loadWritableSession(db, challenge.sessionId);
  if (!session) return { ok: false, error: "RACE_NOT_FOUND" };

  const writable = checkPredictionWrite(session, now);
  if (!writable.writable) {
    return {
      ok: false,
      error:
        writable.reason === "LOCK_TIME_REACHED"
          ? "LOCK_TIME_REACHED"
          : "STATUS_NOT_OPEN",
    };
  }

  const driver = await isActiveDriver(db, session.seasonId, input.driverExternalId);
  if (!driver) return { ok: false, error: "INVALID_DRIVER" };
  if (driver.id === challenge.challengerDriverId) {
    return { ok: false, error: "SAME_DRIVER" };
  }

  const updated = await db
    .update(gameChallenges)
    .set({ opponentDriverId: driver.id, updatedAt: now })
    .where(
      and(
        eq(gameChallenges.id, challenge.id),
        eq(gameChallenges.opponentId, input.userId),
        sql`${gameChallenges.opponentDriverId} is null`,
      ),
    )
    .returning({ id: gameChallenges.id });

  if (updated.length === 0) return { ok: false, error: "ALREADY_ANSWERED" };
  return { ok: true };
}

/**
 * A challenge can be withdrawn while the opponent has not answered yet and
 * the race is still open — both sides can therefore cancel or decline.
 */
export async function cancelChallenge(input: {
  userId: string;
  challengeId: string;
  now?: Date;
}): Promise<ChallengeWriteResult> {
  const db = getDb();
  const now = input.now ?? new Date();

  const [challenge] = await db
    .select()
    .from(gameChallenges)
    .where(eq(gameChallenges.id, input.challengeId))
    .limit(1);
  if (!challenge) return { ok: false, error: "CHALLENGE_NOT_FOUND" };
  if (
    challenge.challengerId !== input.userId &&
    challenge.opponentId !== input.userId
  ) {
    return { ok: false, error: "NOT_YOUR_CHALLENGE" };
  }
  if (challenge.opponentDriverId !== null) {
    return { ok: false, error: "CANNOT_CANCEL" };
  }

  const session = await loadWritableSession(db, challenge.sessionId);
  if (!session) return { ok: false, error: "RACE_NOT_FOUND" };
  if (!checkPredictionWrite(session, now).writable) {
    return { ok: false, error: "CANNOT_CANCEL" };
  }

  await db
    .delete(gameChallenges)
    .where(
      and(
        eq(gameChallenges.id, challenge.id),
        sql`${gameChallenges.opponentDriverId} is null`,
      ),
    );
  return { ok: true };
}
