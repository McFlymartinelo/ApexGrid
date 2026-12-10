import { and, asc, desc, eq, inArray, max } from "drizzle-orm";

import { getDb } from "./db";
import {
  constructorStandings,
  driverStandings,
  drivers,
  grandsPrix,
  seasonPicks,
  seasons,
  sessions,
} from "./db/schema";
import {
  SEASON_PICK_KINDS,
  SEASON_PICK_LABELS,
  SEASON_PICK_POINTS,
  areSeasonPicksOpen,
  seasonPickPoints,
  seasonPickState,
  seasonPicksLockAt,
  validateSeasonPickChoice,
  type SeasonChampions,
  type SeasonPickKind,
  type SeasonPickState,
} from "./season-picks";

type Db = ReturnType<typeof getDb>;

export type SeasonPickDriverOption = {
  externalId: string;
  code: string;
  fullName: string;
  teamName: string;
  teamColorHex: string;
  headshotUrl: string | null;
  /** Position in the latest official standings; null before the first round. */
  standingPosition: number | null;
};

export type SeasonPickConstructorOption = {
  teamName: string;
  teamColorHex: string;
  standingPosition: number | null;
};

export type SeasonPickEntry = {
  kind: SeasonPickKind;
  label: string;
  choice: string | null;
  state: SeasonPickState;
  /** Points won (0 unless state is WON), and the points at stake. */
  points: number;
  potentialPoints: number;
};

export type SeasonPicksView = {
  seasonId: string;
  seasonYear: number;
  open: boolean;
  lockAtUtc: string | null;
  drivers: SeasonPickDriverOption[];
  constructors: SeasonPickConstructorOption[];
  picks: SeasonPickEntry[];
};

/**
 * The championship is decided once every Grand Prix of the calendar has a FINAL
 * race. The champions are then P1 of the latest standings snapshot.
 */
export async function loadSeasonChampions(
  db: Db,
  seasonId: string,
): Promise<SeasonChampions> {
  const none: SeasonChampions = { driverExternalId: null, constructorName: null };

  const raceRows = await db
    .select({ status: sessions.status })
    .from(grandsPrix)
    .leftJoin(
      sessions,
      and(eq(sessions.grandPrixId, grandsPrix.id), eq(sessions.type, "RACE")),
    )
    .where(eq(grandsPrix.seasonId, seasonId));

  if (raceRows.length === 0) return none;
  if (!raceRows.every((row) => row.status === "FINAL")) return none;

  const [latestDriverRound] = await db
    .select({ round: max(driverStandings.round) })
    .from(driverStandings)
    .where(eq(driverStandings.seasonId, seasonId));
  const [latestConstructorRound] = await db
    .select({ round: max(constructorStandings.round) })
    .from(constructorStandings)
    .where(eq(constructorStandings.seasonId, seasonId));

  let driverExternalId: string | null = null;
  if (latestDriverRound?.round) {
    const [row] = await db
      .select({ externalId: drivers.externalId })
      .from(driverStandings)
      .innerJoin(drivers, eq(drivers.id, driverStandings.driverId))
      .where(
        and(
          eq(driverStandings.seasonId, seasonId),
          eq(driverStandings.round, latestDriverRound.round),
          eq(driverStandings.position, 1),
        ),
      )
      .limit(1);
    driverExternalId = row?.externalId ?? null;
  }

  let constructorName: string | null = null;
  if (latestConstructorRound?.round) {
    const [row] = await db
      .select({ teamName: constructorStandings.teamName })
      .from(constructorStandings)
      .where(
        and(
          eq(constructorStandings.seasonId, seasonId),
          eq(constructorStandings.round, latestConstructorRound.round),
          eq(constructorStandings.position, 1),
        ),
      )
      .limit(1);
    constructorName = row?.teamName ?? null;
  }

  return { driverExternalId, constructorName };
}

async function loadFirstGrandPrixStart(
  db: Db,
  seasonId: string,
): Promise<Date | null> {
  const [first] = await db
    .select({ startsAtUtc: grandsPrix.startsAtUtc })
    .from(grandsPrix)
    .where(eq(grandsPrix.seasonId, seasonId))
    .orderBy(asc(grandsPrix.round))
    .limit(1);
  return first?.startsAtUtc ?? null;
}

async function loadActiveSeason(db: Db) {
  const [season] = await db
    .select({ id: seasons.id, year: seasons.year })
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  return season ?? null;
}

/** Points earned from season picks, by user, for a season (0 until decided). */
export async function loadSeasonPickPoints(
  db: Db,
  seasonId: string,
  userIds: readonly string[],
): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  if (userIds.length === 0) return totals;

  const champions = await loadSeasonChampions(db, seasonId);
  if (champions.driverExternalId === null && champions.constructorName === null) {
    return totals;
  }

  const rows = await db
    .select({
      userId: seasonPicks.userId,
      kind: seasonPicks.kind,
      choice: seasonPicks.choice,
    })
    .from(seasonPicks)
    .where(
      and(
        eq(seasonPicks.seasonId, seasonId),
        inArray(seasonPicks.userId, [...userIds]),
      ),
    );

  for (const row of rows) {
    const state = seasonPickState({
      kind: row.kind,
      choice: row.choice,
      open: false,
      champions,
    });
    const points = seasonPickPoints(state, row.kind);
    if (points > 0) {
      totals.set(row.userId, (totals.get(row.userId) ?? 0) + points);
    }
  }
  return totals;
}

export async function getSeasonPicksView(
  userId: string,
  now: Date = new Date(),
): Promise<SeasonPicksView | null> {
  const db = getDb();
  const season = await loadActiveSeason(db);
  if (!season) return null;

  const [driverRows, pickRows, firstStart, champions] = await Promise.all([
    db
      .select()
      .from(drivers)
      .where(and(eq(drivers.seasonId, season.id), eq(drivers.isActive, true)))
      .orderBy(asc(drivers.fullName)),
    db
      .select()
      .from(seasonPicks)
      .where(
        and(eq(seasonPicks.userId, userId), eq(seasonPicks.seasonId, season.id)),
      ),
    loadFirstGrandPrixStart(db, season.id),
    loadSeasonChampions(db, season.id),
  ]);

  const [latestDriverRound] = await db
    .select({ round: max(driverStandings.round) })
    .from(driverStandings)
    .where(eq(driverStandings.seasonId, season.id));
  const [latestConstructorRound] = await db
    .select({ round: max(constructorStandings.round) })
    .from(constructorStandings)
    .where(eq(constructorStandings.seasonId, season.id));

  const driverPosition = new Map<string, number>();
  if (latestDriverRound?.round) {
    const rows = await db
      .select({
        driverId: driverStandings.driverId,
        position: driverStandings.position,
      })
      .from(driverStandings)
      .where(
        and(
          eq(driverStandings.seasonId, season.id),
          eq(driverStandings.round, latestDriverRound.round),
        ),
      );
    for (const row of rows) driverPosition.set(row.driverId, row.position);
  }

  const constructorPosition = new Map<string, number>();
  if (latestConstructorRound?.round) {
    const rows = await db
      .select({
        teamName: constructorStandings.teamName,
        position: constructorStandings.position,
      })
      .from(constructorStandings)
      .where(
        and(
          eq(constructorStandings.seasonId, season.id),
          eq(constructorStandings.round, latestConstructorRound.round),
        ),
      )
      .orderBy(desc(constructorStandings.position));
    for (const row of rows) constructorPosition.set(row.teamName, row.position);
  }

  const driverOptions: SeasonPickDriverOption[] = driverRows
    .map((driver) => ({
      externalId: driver.externalId,
      code: driver.code,
      fullName: driver.fullName,
      teamName: driver.teamName,
      teamColorHex: driver.teamColorHex,
      headshotUrl: driver.headshotUrl,
      standingPosition: driverPosition.get(driver.id) ?? null,
    }))
    .sort(
      (a, b) =>
        (a.standingPosition ?? 99) - (b.standingPosition ?? 99) ||
        a.fullName.localeCompare(b.fullName, "fr"),
    );

  const teamColors = new Map<string, string>();
  for (const driver of driverRows) {
    if (!teamColors.has(driver.teamName)) {
      teamColors.set(driver.teamName, driver.teamColorHex);
    }
  }
  const constructorOptions: SeasonPickConstructorOption[] = [
    ...teamColors.entries(),
  ]
    .map(([teamName, teamColorHex]) => ({
      teamName,
      teamColorHex,
      standingPosition: constructorPosition.get(teamName) ?? null,
    }))
    .sort(
      (a, b) =>
        (a.standingPosition ?? 99) - (b.standingPosition ?? 99) ||
        a.teamName.localeCompare(b.teamName, "fr"),
    );

  const open = areSeasonPicksOpen(firstStart, now);
  const choiceByKind = new Map(pickRows.map((row) => [row.kind, row.choice]));

  const picks: SeasonPickEntry[] = SEASON_PICK_KINDS.map((kind) => {
    const choice = choiceByKind.get(kind) ?? null;
    const state =
      choice === null
        ? open
          ? "OPEN"
          : "LOCKED"
        : seasonPickState({ kind, choice, open, champions });
    return {
      kind,
      label: SEASON_PICK_LABELS[kind],
      choice,
      state,
      points: seasonPickPoints(state, kind),
      potentialPoints: SEASON_PICK_POINTS[kind],
    };
  });

  return {
    seasonId: season.id,
    seasonYear: season.year,
    open,
    lockAtUtc: seasonPicksLockAt(firstStart)?.toISOString() ?? null,
    drivers: driverOptions,
    constructors: constructorOptions,
    picks,
  };
}

export type SaveSeasonPickResult =
  | { ok: true }
  | {
      ok: false;
      error:
        | "NO_ACTIVE_SEASON"
        | "SEASON_PICKS_CLOSED"
        | "INVALID_CHOICE"
        | "UNKNOWN";
    };

export async function saveSeasonPick(
  userId: string,
  kind: SeasonPickKind,
  choice: string,
  now: Date = new Date(),
  options: { bypassLock?: boolean } = {},
): Promise<SaveSeasonPickResult> {
  const db = getDb();
  const season = await loadActiveSeason(db);
  if (!season) return { ok: false, error: "NO_ACTIVE_SEASON" };

  const firstStart = await loadFirstGrandPrixStart(db, season.id);
  if (!options.bypassLock && !areSeasonPicksOpen(firstStart, now)) {
    return { ok: false, error: "SEASON_PICKS_CLOSED" };
  }

  const activeDrivers = await db
    .select({ externalId: drivers.externalId, teamName: drivers.teamName })
    .from(drivers)
    .where(and(eq(drivers.seasonId, season.id), eq(drivers.isActive, true)));

  const allowed =
    kind === "DRIVER_CHAMPION"
      ? activeDrivers.map((driver) => driver.externalId)
      : [...new Set(activeDrivers.map((driver) => driver.teamName))];

  const validation = validateSeasonPickChoice(choice, allowed);
  if (!validation.ok) return { ok: false, error: "INVALID_CHOICE" };

  await db
    .insert(seasonPicks)
    .values({
      userId,
      seasonId: season.id,
      kind,
      choice: validation.value,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [seasonPicks.userId, seasonPicks.seasonId, seasonPicks.kind],
      set: { choice: validation.value, updatedAt: now },
    });

  return { ok: true };
}
