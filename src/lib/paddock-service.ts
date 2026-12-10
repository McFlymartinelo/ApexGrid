import { and, eq, inArray, max } from "drizzle-orm";

import { getDb } from "./db";
import {
  driverStandings,
  drivers,
  grandsPrix,
  paddockDuels,
  sessions,
} from "./db/schema";
import type { SessionStatus } from "./domain";
import {
  pickClosestTeammatePair,
  type PaddockDuelPair,
} from "./paddock-duel";

/**
 * V2 Lot A Â§2.1 â€” duel generation and admin override.
 *
 * A duel is frozen as soon as the session can accept bets (`OPEN`, i.e. once
 * the odds are published). Both operations therefore only work on a `LOCKED`,
 * unpublished RACE.
 */

export type PaddockDuelServiceError =
  | "SESSION_NOT_FOUND"
  | "NOT_RACE"
  | "ODDS_PUBLISHED"
  | "UNKNOWN_DRIVER"
  | "NOT_TEAMMATES"
  | "NO_STANDINGS"
  | "NO_PAIR"
  | "EXISTS";

export type EnsureDuelResult =
  | { created: true; pair: PaddockDuelPair }
  | { created: false; reason: PaddockDuelServiceError };

export type OverrideDuelResult =
  | { ok: true }
  | { ok: false; reason: PaddockDuelServiceError; message?: string };

async function loadDuelSession(sessionId: string) {
  const db = getDb();
  const [row] = await db
    .select({
      sessionId: sessions.id,
      type: sessions.type,
      status: sessions.status,
      oddsPublishedAt: sessions.oddsPublishedAt,
      seasonId: grandsPrix.seasonId,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  return row ?? null;
}

/**
 * Â§2.1 â€” the duel is immutable as soon as the session can accept bets
 * (`OPEN`), which only happens once the odds are published.
 */
export function isPaddockDuelEditable(session: {
  status: SessionStatus;
  oddsPublishedAt: Date | null;
}): boolean {
  return session.status === "LOCKED" && session.oddsPublishedAt === null;
}

/**
 * Generates the automatic duel when the RACE odds are created. Idempotent: an
 * existing duel (generated or overridden) is never replaced.
 */
export async function ensurePaddockDuelForSession(
  sessionId: string,
): Promise<EnsureDuelResult> {
  const session = await loadDuelSession(sessionId);
  if (!session) return { created: false, reason: "SESSION_NOT_FOUND" };
  if (session.type !== "RACE") return { created: false, reason: "NOT_RACE" };
  if (!isPaddockDuelEditable(session)) {
    return { created: false, reason: "ODDS_PUBLISHED" };
  }

  const db = getDb();

  const [existing] = await db
    .select({ id: paddockDuels.id })
    .from(paddockDuels)
    .where(eq(paddockDuels.sessionId, sessionId))
    .limit(1);
  if (existing) return { created: false, reason: "EXISTS" };

  const [latest] = await db
    .select({ round: max(driverStandings.round) })
    .from(driverStandings)
    .where(eq(driverStandings.seasonId, session.seasonId));
  if (typeof latest?.round !== "number") {
    return { created: false, reason: "NO_STANDINGS" };
  }

  const rows = await db
    .select({
      driverId: drivers.id,
      externalId: drivers.externalId,
      teamName: drivers.teamName,
      position: driverStandings.position,
    })
    .from(drivers)
    .leftJoin(
      driverStandings,
      and(
        eq(driverStandings.driverId, drivers.id),
        eq(driverStandings.seasonId, session.seasonId),
        eq(driverStandings.round, latest.round),
      ),
    )
    .where(
      and(
        eq(drivers.seasonId, session.seasonId),
        eq(drivers.isActive, true),
      ),
    );

  const pair = pickClosestTeammatePair(rows);
  if (!pair) return { created: false, reason: "NO_PAIR" };

  const inserted = await db
    .insert(paddockDuels)
    .values({
      sessionId,
      driverAId: pair.driverAId,
      driverBId: pair.driverBId,
      teamName: pair.teamName,
    })
    .onConflictDoNothing({ target: paddockDuels.sessionId })
    .returning({ id: paddockDuels.id });

  return inserted.length > 0
    ? { created: true, pair }
    : { created: false, reason: "EXISTS" };
}

/**
 * Admin override before publication. Both drivers must be active teammates of
 * the weekend; the session must still be LOCKED and unpublished.
 */
export async function overridePaddockDuel(input: {
  sessionId: string;
  driverAExternalId: string;
  driverBExternalId: string;
}): Promise<OverrideDuelResult> {
  if (input.driverAExternalId === input.driverBExternalId) {
    return {
      ok: false,
      reason: "NOT_TEAMMATES",
      message: "Choisis deux pilotes diffÃ©rents.",
    };
  }

  const session = await loadDuelSession(input.sessionId);
  if (!session) return { ok: false, reason: "SESSION_NOT_FOUND" };
  if (session.type !== "RACE") return { ok: false, reason: "NOT_RACE" };
  if (!isPaddockDuelEditable(session)) {
    return {
      ok: false,
      reason: "ODDS_PUBLISHED",
      message: "Le duel est figÃ© dÃ¨s que les cotes sont publiÃ©es.",
    };
  }

  const db = getDb();
  const selected = await db
    .select({
      id: drivers.id,
      externalId: drivers.externalId,
      teamName: drivers.teamName,
    })
    .from(drivers)
    .where(
      and(
        eq(drivers.seasonId, session.seasonId),
        eq(drivers.isActive, true),
        inArray(drivers.externalId, [
          input.driverAExternalId,
          input.driverBExternalId,
        ]),
      ),
    );

  if (selected.length !== 2) {
    return {
      ok: false,
      reason: "UNKNOWN_DRIVER",
      message: "Pilote introuvable ou inactif pour cette saison.",
    };
  }

  const [first, second] = selected;
  if (!first || !second || first.teamName !== second.teamName) {
    return {
      ok: false,
      reason: "NOT_TEAMMATES",
      message: "Le duel doit opposer deux coÃ©quipiers.",
    };
  }

  const [driverA, driverB] =
    first.externalId === input.driverAExternalId
      ? [first, second]
      : [second, first];

  await db
    .insert(paddockDuels)
    .values({
      sessionId: input.sessionId,
      driverAId: driverA.id,
      driverBId: driverB.id,
      teamName: driverA.teamName,
    })
    .onConflictDoUpdate({
      target: paddockDuels.sessionId,
      set: {
        driverAId: driverA.id,
        driverBId: driverB.id,
        teamName: driverA.teamName,
      },
    });

  return { ok: true };
}

