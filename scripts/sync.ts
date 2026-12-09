import "dotenv/config";

import { closeDb } from "../src/lib/db";
import { syncCalendar } from "../src/lib/sync/calendar-sync";

const seasonYear = Number(
  process.env.SEASON_YEAR ?? new Date().getUTCFullYear(),
);

if (!Number.isInteger(seasonYear) || seasonYear < 1950) {
  console.error(`[sync] invalid SEASON_YEAR: ${process.env.SEASON_YEAR}`);
  process.exit(1);
}

syncCalendar(seasonYear)
  .then((result) => {
    if (result.skipped) {
      console.log(`[sync] skipped: ${result.skipped}`);
      for (const warning of result.warnings) console.warn(`[sync] ${warning}`);
      return;
    }
    console.log(
      `[sync] season ${result.seasonYear}: ${result.grandsPrix} GP, ${result.sessions} new sessions, ${result.drivers} drivers.`,
    );
    for (const warning of result.warnings) console.warn(`[sync] ${warning}`);
  })
  .catch((error) => {
    console.error(
      "[sync] failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
