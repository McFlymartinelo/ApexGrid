import { and, asc, desc, eq, inArray, max } from "drizzle-orm";

import { buildOfficialSessionResult } from "./classification";
import { getDb } from "./db";
import {
  constructorStandings,
  driverStandings,
  drivers,
  grandsPrix,
  seasons,
  sessionResults,
  sessionScores,
  sessions,
} from "./db/schema";
import { SESSION_LABELS, type SessionStatus } from "./domain";
import { constructorIdForTeamName } from "./f1-metadata";
import { parseExtraSessionsJson } from "./practice-types";
import { getSeasonVersion } from "./season-version";
import { getEffectiveStatus } from "./session-status";
import { parseStoredResultPayload } from "./results/types";
import type {
  CalendarGrandPrixView,
  CalendarPodiumEntry,
  CalendarSessionView,
  CalendarView,
  StandingsView,
} from "./calendar-types";

export type CalendarSection = "PAST" | "CURRENT" | "UPCOMING";

/** Past / current / upcoming relative to the sessions of one weekend. */
export function calendarSection(
  firstSessionAt: Date,
  lastSessionAt: Date,
  now: Date,
): CalendarSection {
  if (now.getTime() < firstSessionAt.getTime()) return "UPCOMING";
  if (now.getTime() > lastSessionAt.getTime()) return "PAST";
  return "CURRENT";
}

/**
 * Badge of a weekend: FINAL only when every session is final, LIVE as soon as
 * one session is live, PROVISIONAL as soon as one session is provisional, OPEN
 * while a session can still be played.
 */
export function aggregateSessionStatus(
  statuses: readonly SessionStatus[],
): SessionStatus {
  if (statuses.length === 0) return "LOCKED";
  if (statuses.every((status) => status === "FINAL")) return "FINAL";
  if (statuses.some((status) => status === "LIVE")) return "LIVE";
  if (statuses.some((status) => status === "PROVISIONAL")) {
    return "PROVISIONAL";
  }
  if (statuses.some((status) => status === "OPEN")) return "OPEN";
  return "LOCKED";
}

function toIso(date: Date): string {
  return date.toISOString();
}

export async function getCalendarView(
  viewerId: string,
  now: Date = new Date(),
  seasonYear?: number,
): Promise<CalendarView | null> {
  const db = getDb();

  let season: typeof seasons.$inferSelect | undefined;

  // `?season=2099` opens the demo championship; unknown years fall back to
  // the active season.
  if (seasonYear !== undefined) {
    season = (
      await db
        .select()
        .from(seasons)
        .where(eq(seasons.year, seasonYear))
        .limit(1)
    )[0];
  }

  if (!season) {
    const [activeSeason] = await db
      .select()
      .from(seasons)
      .where(eq(seasons.isActive, true))
      .limit(1);

    season =
      activeSeason ??
      (
        await db.select().from(seasons).orderBy(desc(seasons.year)).limit(1)
      )[0];
  }

  if (!season) return null;
  const version = await getSeasonVersion(season.year, now);

  const gpRows = await db
    .select()
    .from(grandsPrix)
    .where(eq(grandsPrix.seasonId, season.id))
    .orderBy(asc(grandsPrix.round));

  if (gpRows.length === 0) return null;

  const gpIds = gpRows.map((row) => row.id);
  const sessionRows = await db
    .select()
    .from(sessions)
    .where(inArray(sessions.grandPrixId, gpIds))
    .orderBy(asc(sessions.startsAtUtc));

  const sessionIds = sessionRows.map((row) => row.id);

  const viewerScores = new Map<
    string,
    { points: number; status: "PROVISIONAL" | "FINAL" }
  >();
  if (sessionIds.length > 0) {
    const rows = await db
      .select({
        sessionId: sessionScores.sessionId,
        points: sessionScores.pointsAwarded,
        status: sessionScores.status,
      })
      .from(sessionScores)
      .where(
        and(
          eq(sessionScores.userId, viewerId),
          inArray(sessionScores.sessionId, sessionIds),
        ),
      );
    for (const row of rows) {
      viewerScores.set(row.sessionId, {
        points: row.points,
        status: row.status,
      });
    }
  }

  const resultRows =
    sessionIds.length === 0
      ? []
      : await db
          .select({
            sessionId: sessionResults.sessionId,
            payload: sessionResults.payloadJson,
            fetchedAt: sessionResults.fetchedAt,
          })
          .from(sessionResults)
          .where(inArray(sessionResults.sessionId, sessionIds))
          .orderBy(asc(sessionResults.fetchedAt));

  const latestResult = new Map<string, unknown>();
  for (const row of resultRows) {
    latestResult.set(row.sessionId, row.payload);
  }

  const driverRows = await db
    .select()
    .from(drivers)
    .where(eq(drivers.seasonId, season.id));
  const driverByExternal = new Map(
    driverRows.map((driver) => [driver.externalId, driver]),
  );

  const sessionByGp = new Map<string, typeof sessionRows>();
  for (const session of sessionRows) {
    const list = sessionByGp.get(session.grandPrixId) ?? [];
    list.push(session);
    sessionByGp.set(session.grandPrixId, list);
  }

  const pointsByGp = new Map<string, number>();
  const provisionalByGp = new Set<string>();
  for (const [sessionId, score] of viewerScores) {
    const session = sessionRows.find((row) => row.id === sessionId);
    if (!session) continue;
    pointsByGp.set(
      session.grandPrixId,
      (pointsByGp.get(session.grandPrixId) ?? 0) + score.points,
    );
    if (score.status === "PROVISIONAL") {
      provisionalByGp.add(session.grandPrixId);
    }
  }

  const entries: Array<{ section: CalendarSection; view: CalendarGrandPrixView }> =
    [];

  for (const grandPrix of gpRows) {
    const weekendSessions = sessionByGp.get(grandPrix.id) ?? [];
    if (weekendSessions.length === 0) continue;

    const sessionViews: CalendarSessionView[] = weekendSessions.map(
      (session) => {
        const status = getEffectiveStatus(
          {
            status: session.status,
            lockAtUtc: session.lockAtUtc,
            startsAtUtc: session.startsAtUtc,
            endsAtUtc: session.endsAtUtc,
            liveEnabled: session.openf1SessionKey !== null,
          },
          now,
        );
        return {
          id: session.id,
          type: session.type,
          label: SESSION_LABELS[session.type],
          startsAtUtc: toIso(session.startsAtUtc),
          status,
          canPredict: status === "OPEN" && session.oddsPublishedAt !== null,
        };
      },
    );

    // The weekend starts with free practice, which lives outside `sessions`.
    const extraTimes = parseExtraSessionsJson(
      grandPrix.extraSessionsJson,
    ).flatMap((session) => [
      new Date(session.startsAtUtc),
      new Date(session.endsAtUtc),
    ]);

    const first = extraTimes.reduce(
      (min, date) => (date.getTime() < min.getTime() ? date : min),
      weekendSessions[0]!.startsAtUtc,
    );
    const last = extraTimes.reduce(
      (max, date) => (date.getTime() > max.getTime() ? date : max),
      weekendSessions.reduce(
        (sessionMax, session) =>
          session.endsAtUtc.getTime() > sessionMax.getTime()
            ? session.endsAtUtc
            : sessionMax,
        weekendSessions[0]!.endsAtUtc,
      ),
    );

    const raceSession = weekendSessions.find(
      (session) => session.type === "RACE",
    );
    const podium: CalendarPodiumEntry[] = [];

    if (raceSession) {
      const payload = parseStoredResultPayload(
        latestResult.get(raceSession.id),
      );
      if (payload) {
        const official = buildOfficialSessionResult({
          sessionType: "RACE",
          rows: payload.rows,
          poleDriverExternalId: payload.poleDriverExternalId,
          fastestLapDataAvailable: payload.fastestLapDataAvailable,
        });
        official.podium.forEach((driverExternalId, index) => {
          if (!driverExternalId) return;
          const driver = driverByExternal.get(driverExternalId);
          if (!driver) return;
          podium.push({
            driverExternalId,
            code: driver.code,
            fullName: driver.fullName,
            teamName: driver.teamName,
            teamColorHex: driver.teamColorHex,
            headshotUrl: driver.headshotUrl,
            position: (index + 1) as 1 | 2 | 3,
          });
        });
      }
    }

    const points = pointsByGp.get(grandPrix.id);

    entries.push({
      section: calendarSection(first, last, now),
      view: {
        id: grandPrix.id,
        round: grandPrix.round,
        name: grandPrix.name,
        circuitName: grandPrix.circuitName,
        circuitExternalId: grandPrix.circuitExternalId,
        country: grandPrix.country,
        timezone: grandPrix.timezone,
        raceStartsAtUtc: toIso(
          raceSession?.startsAtUtc ?? grandPrix.startsAtUtc,
        ),
        firstSessionAtUtc: toIso(first),
        lastSessionAtUtc: toIso(last),
        status: aggregateSessionStatus(
          sessionViews.map((session) => session.status),
        ),
        sessions: sessionViews,
        points: points ?? null,
        provisional: provisionalByGp.has(grandPrix.id),
        podium,
      },
    });
  }

  const byRound = (
    a: { view: CalendarGrandPrixView },
    b: { view: CalendarGrandPrixView },
  ) => a.view.round - b.view.round;

  const past = entries
    .filter((entry) => entry.section === "PAST")
    .sort(byRound)
    .reverse()
    .map((entry) => entry.view);
  const current = entries
    .filter((entry) => entry.section === "CURRENT")
    .sort(byRound)
    .map((entry) => entry.view);
  const upcoming = entries
    .filter((entry) => entry.section === "UPCOMING")
    .sort(byRound)
    .map((entry) => entry.view);

  return {
    seasonYear: season.year,
    version,
    totalRounds: gpRows.length,
    past,
    current,
    upcoming,
    standings: await loadStandings(
      season.id,
      aggregateSeasonStats(sessionRows, latestResult),
    ),
  };
}

type SeasonDriverAggregate = {
  podiums: number;
  poles: number;
  fastestLaps: number;
  starts: number;
};

function bump(
  map: Map<string, SeasonDriverAggregate>,
  driverExternalId: string,
  key: keyof SeasonDriverAggregate,
): void {
  const current = map.get(driverExternalId) ?? {
    podiums: 0,
    poles: 0,
    fastestLaps: 0,
    starts: 0,
  };
  current[key] += 1;
  map.set(driverExternalId, current);
}

/**
 * Derives the display stats of the current season from the stored official
 * results: race podiums / fastest laps, qualifying poles and race starts.
 */
function aggregateSeasonStats(
  sessionRows: readonly (typeof sessions.$inferSelect)[],
  latestResult: ReadonlyMap<string, unknown>,
): Map<string, SeasonDriverAggregate> {
  const stats = new Map<string, SeasonDriverAggregate>();

  for (const session of sessionRows) {
    const payload = parseStoredResultPayload(latestResult.get(session.id));
    if (!payload) continue;

    const official = buildOfficialSessionResult({
      sessionType: session.type,
      rows: payload.rows,
      poleDriverExternalId: payload.poleDriverExternalId,
      fastestLapDataAvailable: payload.fastestLapDataAvailable,
    });

    if (session.type === "RACE") {
      official.podium.forEach((driverExternalId) => {
        if (driverExternalId) bump(stats, driverExternalId, "podiums");
      });
      if (official.fastestLapWinnerDriverId) {
        bump(stats, official.fastestLapWinnerDriverId, "fastestLaps");
      }
      for (const [driverExternalId, category] of Object.entries(
        official.categoriesByDriver,
      )) {
        if (category !== "DNS") bump(stats, driverExternalId, "starts");
      }
    }

    if (session.type === "QUALIFYING" && official.poleDriverExternalId) {
      bump(stats, official.poleDriverExternalId, "poles");
    }
  }

  return stats;
}

async function loadStandings(
  seasonId: string,
  aggregates: ReadonlyMap<string, SeasonDriverAggregate> = new Map(),
): Promise<StandingsView> {
  const db = getDb();

  const [[latestDriver], [latestConstructor]] = await Promise.all([
    db
      .select({ round: max(driverStandings.round) })
      .from(driverStandings)
      .where(eq(driverStandings.seasonId, seasonId)),
    db
      .select({ round: max(constructorStandings.round) })
      .from(constructorStandings)
      .where(eq(constructorStandings.seasonId, seasonId)),
  ]);

  const rounds = [latestDriver?.round, latestConstructor?.round].filter(
    (value): value is number => typeof value === "number" && value > 0,
  );
  const round = rounds.length > 0 ? Math.max(...rounds) : null;

  if (round === null) {
    return { round: null, drivers: [], constructors: [] };
  }

  const [driverRows, constructorRows] = await Promise.all([
    db
      .select({
        position: driverStandings.position,
        points: driverStandings.points,
        wins: driverStandings.wins,
        driverExternalId: drivers.externalId,
        code: drivers.code,
        number: drivers.number,
        fullName: drivers.fullName,
        nationality: drivers.nationality,
        teamName: drivers.teamName,
        teamColorHex: drivers.teamColorHex,
        headshotUrl: drivers.headshotUrl,
      })
      .from(driverStandings)
      .innerJoin(drivers, eq(driverStandings.driverId, drivers.id))
      .where(
        and(
          eq(driverStandings.seasonId, seasonId),
          eq(driverStandings.round, round),
        ),
      )
      .orderBy(asc(driverStandings.position)),
    db
      .select({
        position: constructorStandings.position,
        points: constructorStandings.points,
        wins: constructorStandings.wins,
        teamName: constructorStandings.teamName,
        teamColorHex: constructorStandings.teamColorHex,
      })
      .from(constructorStandings)
      .where(
        and(
          eq(constructorStandings.seasonId, seasonId),
          eq(constructorStandings.round, round),
        ),
      )
      .orderBy(asc(constructorStandings.position)),
  ]);

  return {
    round,
    drivers: driverRows.map((row) => {
      const stats = aggregates.get(row.driverExternalId);
      return {
        ...row,
        podiums: stats?.podiums ?? 0,
        poles: stats?.poles ?? 0,
        fastestLaps: stats?.fastestLaps ?? 0,
        starts: stats?.starts ?? 0,
      };
    }),
    constructors: constructorRows.map((row) => ({
      ...row,
      constructorExternalId: constructorIdForTeamName(row.teamName),
    })),
  };
}
