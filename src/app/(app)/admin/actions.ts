"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isAdminViewer } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import {
  circuitInsights,
  driverOdds,
  drivers,
  grandsPrix,
  seasons,
  sessions,
} from "@/lib/db/schema";
import { refreshCircuitInsights } from "@/lib/insights-service";
import { devToolsEnabled } from "@/lib/flags";
import { fetchJolpica } from "@/lib/jolpica/client";
import {
  normalizeDriverStandings,
} from "@/lib/jolpica/normalize";
import { driverStandingsResponseSchema } from "@/lib/jolpica/schemas";
import {
  formatOddCents,
  generateDefaultOdds,
  parseOddToCents,
} from "@/lib/odds";
import { refundJokersForCancelledSession } from "@/lib/jokers-service";
import { processSessionResults } from "@/lib/results/fetch-service";
import {
  formatResyncMessage,
  resyncDriversAndResults,
} from "@/lib/sync/resync";
import {
  finalizeSession,
  getLatestStoredResult,
  recalculateSessionScores,
  storeSessionResult,
} from "@/lib/results/service";
import {
  buildManualResultPayload,
  hashResultPayload,
  type ManualResultInput,
  type StoredResultPayload,
} from "@/lib/results/types";
import {
  ensurePaddockDuelForSession,
  overridePaddockDuel,
} from "@/lib/paddock-service";
import type {
  AdminActionError,
  AdminActionResult,
} from "@/lib/admin-types";

class AdminActionFailure extends Error {
  constructor(readonly code: AdminActionError, message?: string) {
    super(message ?? code);
    this.name = "AdminActionFailure";
  }
}

async function authorized(): Promise<boolean> {
  return devToolsEnabled() || (await isAdminViewer());
}

function failure(error: unknown): AdminActionResult {
  if (error instanceof AdminActionFailure) {
    return { ok: false, error: error.code, message: error.message };
  }
  console.error(
    "[admin] action failed:",
    error instanceof Error ? error.message : "unknown error",
  );
  return { ok: false, error: "INTERNAL" };
}

function revalidateAll(): void {
  revalidatePath("/admin");
  revalidatePath("/gp");
  revalidatePath("/grid");
  revalidatePath("/leagues");
}

/**
 * V2 Lot A — a duel is generated with the RACE odds. Never blocks the odds
 * operation: an admin can still set the duel manually before publication.
 */
async function ensureDuelAfterOdds(
  sessionId: string,
  sessionType: string,
): Promise<void> {
  if (sessionType !== "RACE") return;
  try {
    const result = await ensurePaddockDuelForSession(sessionId);
    if (!result.created && result.reason !== "EXISTS") {
      console.warn(`[admin] Paddock duel not generated: ${result.reason}.`);
    }
  } catch (error) {
    console.error(
      "[admin] Paddock duel generation failed:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}

const sessionIdSchema = z.string().uuid();

async function loadSession(sessionId: string) {
  const db = getDb();
  const [row] = await db
    .select({
      sessionId: sessions.id,
      type: sessions.type,
      status: sessions.status,
      lockAtUtc: sessions.lockAtUtc,
      oddsPublishedAt: sessions.oddsPublishedAt,
      grandPrixId: sessions.grandPrixId,
      seasonId: grandsPrix.seasonId,
      round: grandsPrix.round,
      seasonYear: seasons.year,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .innerJoin(seasons, eq(grandsPrix.seasonId, seasons.id))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  return row ?? null;
}

async function fetchStandings(year: number) {
  const current = await fetchJolpica(
    `${year}/driverStandings.json`,
    driverStandingsResponseSchema,
  );
  const currentList = normalizeDriverStandings(
    current.MRData.StandingsTable.StandingsLists[0]?.DriverStandings ?? [],
  );
  if (currentList.length > 0 || year <= 1950) return currentList;

  const previous = await fetchJolpica(
    `${year - 1}/driverStandings.json`,
    driverStandingsResponseSchema,
  );
  return normalizeDriverStandings(
    previous.MRData.StandingsTable.StandingsLists[0]?.DriverStandings ?? [],
  );
}

const oddsEntrySchema = z.object({
  driverExternalId: z.string().min(1).max(64),
  podiumOdd: z.string(),
  poleOdd: z.string(),
  fastestLapOdd: z.string(),
  dnfOdd: z.string(),
});

const saveOddsSchema = z.object({
  sessionId: z.string().uuid(),
  odds: z.array(oddsEntrySchema).min(1),
});

export async function generateOddsAction(
  sessionId: string,
): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return { ok: false, error: "INVALID_INPUT" };
  }

  try {
    const session = await loadSession(sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };
    if (session.oddsPublishedAt) {
      return { ok: false, error: "ODDS_PUBLISHED" };
    }

    const db = getDb();
    const activeDrivers = await db
      .select({ id: drivers.id, externalId: drivers.externalId })
      .from(drivers)
      .where(
        and(
          eq(drivers.seasonId, session.seasonId),
          eq(drivers.isActive, true),
        ),
      )
      .orderBy(drivers.fullName);

    if (activeDrivers.length === 0) {
      return { ok: false, error: "NO_STANDINGS" };
    }

    const standings = await fetchStandings(session.seasonYear).catch(
      (error: unknown) => {
        throw new AdminActionFailure(
          "NO_STANDINGS",
          error instanceof Error
            ? `Classement indisponible : ${error.message}`
            : "Classement indisponible.",
        );
      },
    );
    if (standings.length === 0) {
      return { ok: false, error: "NO_STANDINGS" };
    }

    const positions = new Map(
      standings.map((entry) => [entry.driverExternalId, entry.position]),
    );
    let nextPosition =
      Math.max(0, ...standings.map((entry) => entry.position)) + 1;

    const generated = generateDefaultOdds(
      activeDrivers.map((driver) => ({
        driverExternalId: driver.externalId,
        position: positions.get(driver.externalId) ?? nextPosition++,
      })),
    );
    const generatedByExternal = new Map(
      generated.map((entry) => [entry.driverExternalId, entry]),
    );

    await db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ oddsPublishedAt: sessions.oddsPublishedAt })
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .for("update");
      if (!locked) throw new AdminActionFailure("SESSION_NOT_FOUND");
      if (locked.oddsPublishedAt) {
        throw new AdminActionFailure("ODDS_PUBLISHED");
      }

      for (const driver of activeDrivers) {
        const odds = generatedByExternal.get(driver.externalId);
        if (!odds) continue;
        await tx
          .insert(driverOdds)
          .values({
            sessionId,
            driverId: driver.id,
            podiumOdd: odds.podiumOdd,
            poleOdd: odds.poleOdd,
            fastestLapOdd: odds.fastestLapOdd,
            dnfOdd: odds.dnfOdd,
          })
          .onConflictDoUpdate({
            target: [driverOdds.sessionId, driverOdds.driverId],
            set: {
              podiumOdd: odds.podiumOdd,
              poleOdd: odds.poleOdd,
              fastestLapOdd: odds.fastestLapOdd,
              dnfOdd: odds.dnfOdd,
            },
          });
      }
    });

    await ensureDuelAfterOdds(sessionId, session.type);
    revalidateAll();
    return { ok: true, message: "Cotes par défaut générées." };
  } catch (error) {
    return failure(error);
  }
}

export async function saveOddsAction(input: {
  sessionId: string;
  odds: {
    driverExternalId: string;
    podiumOdd: string;
    poleOdd: string;
    fastestLapOdd: string;
    dnfOdd: string;
  }[];
}): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }

  const parsed = saveOddsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const session = await loadSession(parsed.data.sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };
    if (session.oddsPublishedAt) {
      return { ok: false, error: "ODDS_PUBLISHED" };
    }

    const db = getDb();
    const activeDrivers = await db
      .select({ id: drivers.id, externalId: drivers.externalId })
      .from(drivers)
      .where(
        and(
          eq(drivers.seasonId, session.seasonId),
          eq(drivers.isActive, true),
        ),
      );
    const activeByExternal = new Map(
      activeDrivers.map((driver) => [driver.externalId, driver.id]),
    );

    const normalized = parsed.data.odds.map((entry) => {
      if (!activeByExternal.has(entry.driverExternalId)) {
        throw new AdminActionFailure("INVALID_INPUT", "Unknown active driver.");
      }
      let podiumOdd: string;
      let poleOdd: string;
      let fastestLapOdd: string;
      let dnfOdd: string;
      try {
        podiumOdd = formatOddCents(parseOddToCents(entry.podiumOdd));
        poleOdd = formatOddCents(parseOddToCents(entry.poleOdd));
        fastestLapOdd = formatOddCents(parseOddToCents(entry.fastestLapOdd));
        dnfOdd = formatOddCents(parseOddToCents(entry.dnfOdd));
      } catch (error) {
        throw new AdminActionFailure(
          "INVALID_INPUT",
          `Cote invalide pour ${entry.driverExternalId} (bornes 1.25–15.00).`,
        );
      }
      return {
        driverId: activeByExternal.get(entry.driverExternalId)!,
        podiumOdd,
        poleOdd,
        fastestLapOdd,
        dnfOdd,
      };
    });

    if (normalized.length !== activeDrivers.length) {
      return {
        ok: false,
        error: "INVALID_INPUT",
        message: "Provide all active drivers.",
      };
    }
    if (new Set(normalized.map((entry) => entry.driverId)).size !== activeDrivers.length) {
      return {
        ok: false,
        error: "INVALID_INPUT",
        message: "Provide each active driver exactly once.",
      };
    }

    await db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ oddsPublishedAt: sessions.oddsPublishedAt })
        .from(sessions)
        .where(eq(sessions.id, parsed.data.sessionId))
        .for("update");
      if (!locked) throw new AdminActionFailure("SESSION_NOT_FOUND");
      if (locked.oddsPublishedAt) {
        throw new AdminActionFailure("ODDS_PUBLISHED");
      }

      for (const entry of normalized) {
        await tx
          .insert(driverOdds)
          .values({
            sessionId: parsed.data.sessionId,
            driverId: entry.driverId,
            podiumOdd: entry.podiumOdd,
            poleOdd: entry.poleOdd,
            fastestLapOdd: entry.fastestLapOdd,
            dnfOdd: entry.dnfOdd,
          })
          .onConflictDoUpdate({
            target: [driverOdds.sessionId, driverOdds.driverId],
            set: {
              podiumOdd: entry.podiumOdd,
              poleOdd: entry.poleOdd,
              fastestLapOdd: entry.fastestLapOdd,
              dnfOdd: entry.dnfOdd,
            },
          });
      }
    });

    await ensureDuelAfterOdds(parsed.data.sessionId, session.type);
    revalidateAll();
    return { ok: true, message: "Cotes enregistrées." };
  } catch (error) {
    return failure(error);
  }
}

export async function publishOddsAction(
  sessionId: string,
): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return { ok: false, error: "INVALID_INPUT" };
  }

  try {
    const session = await loadSession(sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };
    if (session.oddsPublishedAt) {
      return { ok: false, error: "ODDS_PUBLISHED" };
    }

    // The duel must exist before the session becomes OPEN (frozen afterwards).
    await ensureDuelAfterOdds(sessionId, session.type);

    const db = getDb();
    const activeDrivers = await db
      .select({ id: drivers.id })
      .from(drivers)
      .where(
        and(
          eq(drivers.seasonId, session.seasonId),
          eq(drivers.isActive, true),
        ),
      );
    const activeIds = activeDrivers.map((driver) => driver.id);
    if (activeIds.length === 0) {
      return {
        ok: false,
        error: "MISSING_ODDS",
        message: "Aucun pilote actif : impossible de publier les cotes.",
      };
    }

    await db.transaction(async (tx) => {
      const [locked] = await tx
        .select({
          status: sessions.status,
          lockAtUtc: sessions.lockAtUtc,
          oddsPublishedAt: sessions.oddsPublishedAt,
        })
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .for("update");
      if (!locked) throw new AdminActionFailure("SESSION_NOT_FOUND");
      if (locked.oddsPublishedAt) {
        throw new AdminActionFailure("ODDS_PUBLISHED");
      }

      const oddsRows =
        activeIds.length === 0
          ? []
          : await tx
              .select({ driverId: driverOdds.driverId })
              .from(driverOdds)
              .where(
                and(
                  eq(driverOdds.sessionId, sessionId),
                  inArray(driverOdds.driverId, activeIds),
                ),
              );

      if (oddsRows.length !== activeIds.length) {
        throw new AdminActionFailure(
          "MISSING_ODDS",
          "Every active driver needs four odds.",
        );
      }

      const now = new Date();
      const opensNow =
        locked.status === "LOCKED" && now.getTime() < locked.lockAtUtc.getTime();

      await tx
        .update(sessions)
        .set({
          oddsPublishedAt: now,
          ...(opensNow ? { status: "OPEN" as const } : {}),
        })
        .where(eq(sessions.id, sessionId));
    });

    revalidateAll();
    return { ok: true, message: "Cotes publiées." };
  } catch (error) {
    return failure(error);
  }
}

const manualResultSchema = z.object({
  sessionId: z.string().uuid(),
  p1: z.string().min(1).max(64),
  p2: z.string().min(1).max(64),
  p3: z.string().min(1).max(64),
  pole: z.string().min(1).max(64).nullable(),
  fastestLap: z.string().min(1).max(64).nullable(),
  dnf: z.array(z.string().min(1).max(64)).max(20),
});

export async function saveManualResultAction(input: {
  sessionId: string;
  p1: string;
  p2: string;
  p3: string;
  pole: string | null;
  fastestLap: string | null;
  dnf: string[];
}): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }

  const parsed = manualResultSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const session = await loadSession(parsed.data.sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };

    const db = getDb();
    const driverRows = await db
      .select({ externalId: drivers.externalId })
      .from(drivers)
      .where(eq(drivers.seasonId, session.seasonId));
    const knownDrivers = new Set(
      driverRows.map((driver) => driver.externalId),
    );

    const selected = [
      parsed.data.p1,
      parsed.data.p2,
      parsed.data.p3,
      parsed.data.pole,
      parsed.data.fastestLap,
      ...parsed.data.dnf,
    ].filter((value): value is string => value !== null);

    if (selected.some((driverId) => !knownDrivers.has(driverId))) {
      return {
        ok: false,
        error: "INVALID_INPUT",
        message: "Unknown driver for this season.",
      };
    }

    let built;
    try {
      built = buildManualResultPayload({
        sessionType: session.type,
        p1: parsed.data.p1,
        p2: parsed.data.p2,
        p3: parsed.data.p3,
        pole: parsed.data.pole,
        fastestLap: parsed.data.fastestLap,
        dnf: parsed.data.dnf,
      } satisfies ManualResultInput);
    } catch (error) {
      return {
        ok: false,
        error: "INVALID_INPUT",
        message: error instanceof Error ? error.message : "Invalid result.",
      };
    }

    await storeSessionResult({
      sessionId: parsed.data.sessionId,
      payload: built.payload,
      source: "MANUAL",
      hash: built.hash,
    });

    const recalculated = await recalculateSessionScores(
      parsed.data.sessionId,
      session.status === "FINAL"
        ? {
            // A post-FINAL correction is an explicit admin reopen (§1.5).
            allowFinal: true,
            reopenFinal: true,
            reason: "ADMIN_REOPEN",
          }
        : {},
    );

    revalidateAll();

    if (!recalculated.ok && recalculated.reason === "INCOMPLETE") {
      return {
        ok: false,
        error: "INCOMPLETE",
        message:
          "Résultat enregistré, mais une donnée manque encore (pole/meilleur tour/cotes).",
      };
    }
    if (!recalculated.ok && recalculated.reason !== "SESSION_FINAL") {
      return {
        ok: false,
        error: "INTERNAL",
        message: recalculated.reason,
      };
    }

    return { ok: true, message: "Résultat manuel enregistré et scores recalculés." };
  } catch (error) {
    return failure(error);
  }
}

const safetyCarResultSchema = z.object({
  sessionId: z.string().uuid(),
  safetyCarDeployed: z.boolean(),
});

/**
 * V2 Lot A §2.4 — manual Safety-Car result when OpenF1 cannot resolve it.
 * Stored inside the latest result payload with `source: "MANUAL"`; the worker
 * preserves it on the next refresh.
 */
export async function setSafetyCarResultAction(input: {
  sessionId: string;
  safetyCarDeployed: boolean;
}): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }

  const parsed = safetyCarResultSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const session = await loadSession(parsed.data.sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };
    if (session.type !== "RACE") {
      return {
        ok: false,
        error: "INVALID_INPUT",
        message: "Le pari Safety Car ne concerne que la course.",
      };
    }

    const latest = await getLatestStoredResult(parsed.data.sessionId);
    if (!latest) {
      return {
        ok: false,
        error: "NO_RESULT",
        message: "Récupère d'abord le classement officiel de la course.",
      };
    }

    const payload: StoredResultPayload = {
      ...latest.payload,
      events: {
        safetyCarDeployed: parsed.data.safetyCarDeployed,
        source: "MANUAL",
      },
    };

    await storeSessionResult({
      sessionId: parsed.data.sessionId,
      payload,
      source: latest.source,
      hash: hashResultPayload(payload),
    });

    const recalculated = await recalculateSessionScores(
      parsed.data.sessionId,
      session.status === "FINAL"
        ? { allowFinal: true, reopenFinal: true, reason: "ADMIN_REOPEN" }
        : {},
    );

    revalidateAll();

    if (!recalculated.ok && recalculated.reason === "INCOMPLETE") {
      return {
        ok: false,
        error: "INCOMPLETE",
        message:
          "Safety Car enregistrée, mais une autre donnée manque encore (pole/meilleur tour/cotes).",
      };
    }
    if (!recalculated.ok && recalculated.reason !== "SESSION_FINAL") {
      return {
        ok: false,
        error: "INTERNAL",
        message: recalculated.reason,
      };
    }

    return {
      ok: true,
      message: "Résultat Safety Car enregistré et scores recalculés.",
    };
  } catch (error) {
    return failure(error);
  }
}

const paddockDuelSchema = z.object({
  sessionId: z.string().uuid(),
  driverAExternalId: z.string().min(1).max(64),
  driverBExternalId: z.string().min(1).max(64),
});

/** V2 Lot A §2.4 — admin override of the teammate duel before publication. */
export async function setPaddockDuelAction(input: {
  sessionId: string;
  driverAExternalId: string;
  driverBExternalId: string;
}): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }

  const parsed = paddockDuelSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const result = await overridePaddockDuel(parsed.data);
    if (!result.ok) {
      return {
        ok: false,
        error:
          result.reason === "SESSION_NOT_FOUND"
            ? "SESSION_NOT_FOUND"
            : result.reason === "ODDS_PUBLISHED"
              ? "ODDS_PUBLISHED"
              : "INVALID_INPUT",
        message: result.message ?? result.reason,
      };
    }

    revalidateAll();
    return { ok: true, message: "Duel Paddock enregistré." };
  } catch (error) {
    return failure(error);
  }
}

const gridPenaltySchema = z.object({
  driverExternalId: z.string().min(1).max(64),
  label: z.string().trim().min(1).max(120),
});

const gridPenaltiesInputSchema = z.object({
  sessionId: z.string().uuid(),
  penalties: z.array(gridPenaltySchema).max(30),
});

/** V2 Lot A §2.4 — known grid penalties shown in the circuit context drawer. */
export async function saveCircuitGridPenaltiesAction(input: {
  sessionId: string;
  penalties: { driverExternalId: string; label: string }[];
}): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }

  const parsed = gridPenaltiesInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  try {
    const session = await loadSession(parsed.data.sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };

    const db = getDb();
    const [grandPrix] = await db
      .select({ circuitExternalId: grandsPrix.circuitExternalId })
      .from(grandsPrix)
      .where(eq(grandsPrix.id, session.grandPrixId))
      .limit(1);
    if (!grandPrix?.circuitExternalId) {
      return {
        ok: false,
        error: "INVALID_INPUT",
        message: "Ce Grand Prix n'a pas d'identifiant de circuit.",
      };
    }

    const activeDrivers = await db
      .select({ externalId: drivers.externalId })
      .from(drivers)
      .where(
        and(
          eq(drivers.seasonId, session.seasonId),
          eq(drivers.isActive, true),
        ),
      );
    const known = new Set(activeDrivers.map((driver) => driver.externalId));

    const deduped = new Map<
      string,
      { driverExternalId: string; label: string }
    >();
    for (const penalty of parsed.data.penalties) {
      if (!known.has(penalty.driverExternalId)) {
        return {
          ok: false,
          error: "INVALID_INPUT",
          message: `Pilote inconnu : ${penalty.driverExternalId}.`,
        };
      }
      deduped.set(penalty.driverExternalId, penalty);
    }
    const penalties = [...deduped.values()];
    const now = new Date();

    await db
      .insert(circuitInsights)
      .values({
        circuitKey: grandPrix.circuitExternalId,
        knownGridPenaltiesJson: penalties,
        updatedAtUtc: now,
      })
      .onConflictDoUpdate({
        target: circuitInsights.circuitKey,
        set: {
          knownGridPenaltiesJson: penalties,
          updatedAtUtc: now,
        },
      });

    revalidateAll();
    return {
      ok: true,
      message: `${penalties.length} pénalité(s) enregistrée(s).`,
    };
  } catch (error) {
    return failure(error);
  }
}

/** Manual refresh of the selected circuit (winners + Safety-Car rate). */
export async function refreshCircuitInsightsAction(
  sessionId: string,
): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return { ok: false, error: "INVALID_INPUT" };
  }

  try {
    const session = await loadSession(sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };

    const db = getDb();
    const [grandPrix] = await db
      .select({ circuitExternalId: grandsPrix.circuitExternalId })
      .from(grandsPrix)
      .where(eq(grandsPrix.id, session.grandPrixId))
      .limit(1);
    if (!grandPrix?.circuitExternalId) {
      return {
        ok: false,
        error: "INVALID_INPUT",
        message: "Ce Grand Prix n'a pas d'identifiant de circuit.",
      };
    }

    const result = await refreshCircuitInsights(grandPrix.circuitExternalId);
    revalidateAll();

    if (result.error) {
      return {
        ok: false,
        error: "INTERNAL",
        message: `Insights indisponibles : ${result.error}`,
      };
    }

    return {
      ok: true,
      message: `Insights rafraîchis : ${result.winners} vainqueur(s), ${result.safetyCarEditions} édition(s) avec OpenF1.`,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function forceRecalcAction(
  sessionId: string,
): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return { ok: false, error: "INVALID_INPUT" };
  }

  try {
    const session = await loadSession(sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };
    if (session.status === "FINAL") {
      return {
        ok: false,
        error: "SESSION_FINAL",
        message:
          "Séance FINAL : utilise l'action « Rouvrir et recalculer ».",
      };
    }

    const result = await recalculateSessionScores(sessionId);

    revalidateAll();

    if (!result.ok) {
      return {
        ok: false,
        error:
          result.reason === "INCOMPLETE"
            ? "INCOMPLETE"
            : result.reason === "NO_RESULT"
              ? "NO_RESULT"
              : result.reason === "SESSION_FINAL"
                ? "SESSION_FINAL"
                : "INTERNAL",
        message: result.reason,
      };
    }

    return {
      ok: true,
      message: `Scores recalculés (${result.scored} grille(s)).`,
    };
  } catch (error) {
    return failure(error);
  }
}

/**
 * V1.5 §1.5 — post-FINAL correction. Reopens the session, recalculates with
 * the latest stored result and records the adjustment as `ADMIN_REOPEN`.
 */
export async function reopenAndRecalcAction(
  sessionId: string,
): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return { ok: false, error: "INVALID_INPUT" };
  }

  try {
    const session = await loadSession(sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };
    if (session.status !== "FINAL") {
      return {
        ok: false,
        error: "INVALID_INPUT",
        message: "Cette action ne s'applique qu'à une séance FINAL.",
      };
    }

    const result = await recalculateSessionScores(sessionId, {
      allowFinal: true,
      reopenFinal: true,
      reason: "ADMIN_REOPEN",
    });

    revalidateAll();

    if (!result.ok) {
      return {
        ok: false,
        error:
          result.reason === "INCOMPLETE"
            ? "INCOMPLETE"
            : result.reason === "NO_RESULT"
              ? "NO_RESULT"
              : "INTERNAL",
        message: result.reason,
      };
    }

    return {
      ok: true,
      message: `Séance rouverte et recalculée (${result.scored} grille(s), ${result.adjustments} ajustement(s)).`,
    };
  } catch (error) {
    return failure(error);
  }
}

/**
 * V1.5 §1.2 — a cancelled session gives its jokers back. Refused as soon as a
 * result exists, because the session is no longer "cancelled".
 */
export async function refundSessionJokersAction(
  sessionId: string,
): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return { ok: false, error: "INVALID_INPUT" };
  }

  try {
    const result = await refundJokersForCancelledSession({ sessionId });

    if (!result.ok) {
      if (result.error === "SESSION_HAS_RESULT") {
        return {
          ok: false,
          error: "SESSION_HAS_RESULT",
          message:
            "Un résultat existe déjà : la séance n'est pas annulée, les jokers restent consommés.",
        };
      }
      return {
        ok: false,
        error:
          result.error === "SESSION_NOT_FOUND" ? "SESSION_NOT_FOUND" : "INTERNAL",
        message: result.error,
      };
    }

    revalidateAll();
    return {
      ok: true,
      message: `${result.refunded ?? 0} joker(s) rendu(s).`,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function setFinalAction(
  sessionId: string,
): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return { ok: false, error: "INVALID_INPUT" };
  }

  try {
    const session = await loadSession(sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };
    const done = await finalizeSession(sessionId);
    if (!done) return { ok: false, error: "SESSION_NOT_FOUND" };
    revalidateAll();
    return { ok: true, message: "Séance passée en FINAL." };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Repairs driver identifiers (notably `verstappen` → `max_verstappen`),
 * re-imports every stored result of the season and recalculates the scores.
 * This is the retroactive fix for an already imported race such as R23.
 */
export async function resyncDriversAndResultsAction(): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }

  try {
    const result = await resyncDriversAndResults();
    revalidateAll();
    return { ok: true, message: formatResyncMessage(result) };
  } catch (error) {
    return failure(error);
  }
}

export async function fetchResultsAction(
  sessionId: string,
): Promise<AdminActionResult> {
  if (!(await authorized())) {
    return { ok: false, error: "UNAUTHORIZED" };
  }
  if (!sessionIdSchema.safeParse(sessionId).success) {
    return { ok: false, error: "INVALID_INPUT" };
  }

  try {
    const outcome = await processSessionResults(sessionId, { force: true });
    revalidateAll();

    if (outcome.status === "NO_RESULT") {
      return {
        ok: false,
        error: "NO_RESULT",
        message: outcome.message ?? "Aucun résultat disponible.",
      };
    }
    if (outcome.status === "INCOMPLETE") {
      return {
        ok: false,
        error: "INCOMPLETE",
        message: "Résultat récupéré, scores en attente (pole/meilleur tour).",
      };
    }
    if (outcome.status === "SESSION_NOT_FOUND") {
      return { ok: false, error: "SESSION_NOT_FOUND" };
    }
    if (outcome.status === "FINAL_PROTECTED") {
      return {
        ok: false,
        error: "SESSION_FINAL",
        message: outcome.message ?? "Séance FINAL : rouvre-la pour recalculer.",
      };
    }

    return {
      ok: true,
      message: `Résultat récupéré (${outcome.status}).`,
    };
  } catch (error) {
    return failure(error);
  }
}
