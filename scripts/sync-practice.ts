import "dotenv/config";

import { and, eq } from "drizzle-orm";

import { closeDb, getDb } from "../src/lib/db";
import { grandsPrix, seasons } from "../src/lib/db/schema";
import {
  syncGrandPrixPractice,
  syncSeasonPractice,
} from "../src/lib/sync/practice-sync";

/**
 * Backfills practice/shootout classifications from OpenF1.
 *
 *   npm run db:practice                 # all GPs of SEASON_YEAR missing results
 *   npm run db:practice -- --round=4    # one Grand Prix (testing/demo)
 *   npm run db:practice -- --force      # refresh already-stored results
 */

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function main() {
  const year = Number(
    argValue("year") ??
      process.env.SEASON_YEAR ??
      new Date().getUTCFullYear(),
  );
  if (!Number.isInteger(year) || year < 1950) {
    throw new Error(`Invalid season year: ${year}`);
  }

  const roundArg = argValue("round");
  const round = roundArg ? Number.parseInt(roundArg, 10) : null;
  const force = hasFlag("force");

  if (round !== null && (!Number.isInteger(round) || round <= 0)) {
    throw new Error(`Invalid round: ${roundArg}`);
  }

  if (round !== null) {
    const [grandPrix] = await getDb()
      .select({ id: grandsPrix.id })
      .from(grandsPrix)
      .innerJoin(seasons, eq(seasons.id, grandsPrix.seasonId))
      .where(and(eq(seasons.year, year), eq(grandsPrix.round, round)))
      .limit(1);
    if (!grandPrix) throw new Error(`No GP for ${year} round ${round}.`);

    const result = await syncGrandPrixPractice(grandPrix.id, { force });
    console.log(
      `[practice] ${year} R${round}: ${result?.sessions
        .map((session) => `${session.type}=${session.status}`)
        .join(", ")}`,
    );
    for (const warning of result?.warnings ?? []) {
      console.warn(`[practice] ${warning}`);
    }
    return;
  }

  const results = await syncSeasonPractice(year, { force });
  for (const result of results) {
    console.log(
      `[practice] R${String(result.round).padStart(2, "0")}: ${result.sessions
        .map((session) => `${session.type}=${session.status}`)
        .join(", ")}`,
    );
    for (const warning of result.warnings) {
      console.warn(`[practice] R${result.round}: ${warning}`);
    }
  }
}

main()
  .catch((error) => {
    console.error(
      "[practice] failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
