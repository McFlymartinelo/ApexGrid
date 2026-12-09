import "dotenv/config";

import { and, eq, sql } from "drizzle-orm";

import { closeDb, getDb } from "../src/lib/db";
import {
  leagueMembers,
  leagues,
  seasons,
  users,
} from "../src/lib/db/schema";

/**
 * Development seed: active season, demo accounts and one league. It
 * deliberately creates **no Grand Prix, driver or fake result**: the calendar
 * is the source of truth and comes from `npm run db:sync` (Jolpica).
 * Run order: `db:seed`, then `db:sync`.
 *
 * Usage:
 *   npm run db:seed            # idempotent upsert
 *   npm run db:seed -- --reset # delete the seeded season first
 */

const SEASON_YEAR = Number(process.env.SEASON_YEAR ?? 2026);
const RESET = process.argv.includes("--reset");
const WITH_DEMO_USER = process.env.SEED_DEMO !== "0";

/** Local demo accounts. All of them can sign in with a dev OTP. */
const SEED_MEMBERS = [
  {
    email: "demo@apexgrid.local",
    displayName: "Florian Demo",
    avatarSeed: "FL",
  },
  {
    email: "thomas@apexgrid.local",
    displayName: "Thomas M.",
    avatarSeed: "TM",
  },
  {
    email: "chloe@apexgrid.local",
    displayName: "Chloé R.",
    avatarSeed: "CR",
  },
] as const;

async function main() {
  const db = getDb();

  await db.transaction(async (tx) => {
    if (RESET) {
      await tx.delete(seasons).where(eq(seasons.year, SEASON_YEAR));
      console.log(`[seed] removed season ${SEASON_YEAR} and its dependencies.`);
    }

    await tx
      .update(seasons)
      .set({ isActive: false })
      .where(sql`${seasons.isActive} = true`);

    const [season] = await tx
      .insert(seasons)
      .values({ year: SEASON_YEAR, isActive: true })
      .onConflictDoUpdate({
        target: seasons.year,
        set: { isActive: true },
      })
      .returning();
    if (!season) throw new Error("Season upsert returned no row.");

    if (!WITH_DEMO_USER) return;

    const memberIdByEmail = new Map<string, string>();

    for (const member of SEED_MEMBERS) {
      const [row] = await tx
        .insert(users)
        .values({
          email: member.email,
          displayName: member.displayName,
          avatarSeed: member.avatarSeed,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: {
            displayName: member.displayName,
            avatarSeed: member.avatarSeed,
          },
        })
        .returning({ id: users.id });
      if (!row) throw new Error(`User upsert failed for ${member.email}.`);
      memberIdByEmail.set(member.email, row.id);
    }

    const demoUserId = memberIdByEmail.get("demo@apexgrid.local");
    if (!demoUserId) throw new Error("Demo user missing.");

    const existingLeague = await tx
      .select({ id: leagues.id })
      .from(leagues)
      .where(
        and(
          eq(leagues.ownerId, demoUserId),
          eq(leagues.seasonId, season.id),
        ),
      )
      .limit(1);

    let leagueId = existingLeague[0]?.id;

    if (!leagueId) {
      const [league] = await tx
        .insert(leagues)
        .values({
          ownerId: demoUserId,
          seasonId: season.id,
          name: "Paddock Trappes",
          inviteCode: "TRP26F1A",
        })
        .returning({ id: leagues.id });
      if (!league) throw new Error("Demo league insert failed.");
      leagueId = league.id;
    }
    if (!leagueId) throw new Error("Demo league id missing.");

    for (const memberId of memberIdByEmail.values()) {
      await tx
        .insert(leagueMembers)
        .values({ leagueId, userId: memberId })
        .onConflictDoNothing();
    }
  });

  console.log(
    `[seed] season ${SEASON_YEAR} ready: demo accounts + league. Run npm run db:sync for the calendar and drivers.`,
  );
  if (WITH_DEMO_USER) {
    console.log(
      "[seed] demo accounts: demo@apexgrid.local, thomas@apexgrid.local, chloe@apexgrid.local — league TRP26F1A.",
    );
  }
}

main()
  .catch((error) => {
    console.error("[seed] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

