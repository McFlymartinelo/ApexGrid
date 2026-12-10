import "dotenv/config";

import { closeDb } from "../src/lib/db";
import {
  formatResyncMessage,
  resyncDriversAndResults,
} from "../src/lib/sync/resync";

/**
 * Retroactive repair of the active season:
 *   npm run db:resync
 *   npm run db:resync -- --year 2026
 *
 * Re-upserts drivers with their exact Jolpica id (`max_verstappen`), merges
 * legacy ids, refreshes standings, re-parses every stored result and
 * recalculates the scores.
 */
const yearIndex = process.argv.indexOf("--year");
const requestedYear =
  yearIndex >= 0 ? Number(process.argv[yearIndex + 1]) : undefined;
const seasonYear =
  requestedYear !== undefined && Number.isInteger(requestedYear) && requestedYear >= 1950
    ? requestedYear
    : undefined;

resyncDriversAndResults(seasonYear)
  .then((result) => {
    console.log(`[resync] ${formatResyncMessage(result)}`);
    for (const warning of result.warnings) {
      console.warn(`[resync] ${warning}`);
    }
  })
  .catch((error) => {
    console.error(
      "[resync] failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
