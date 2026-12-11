import "dotenv/config";

import { closeDb } from "../src/lib/db";
import { runCircuitBriefingJob } from "../src/lib/jobs/briefing";
import { runSessionEnrichmentJob } from "../src/lib/jobs/enrichment";

/**
 * V3 — backfill Race Intelligence blocks.
 *
 *   npm run db:enrich -- --season 2026 --round 1
 *   npm run db:enrich -- --season 2026 --limit 3 --force
 *   npm run db:enrich -- --briefing --force
 */

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function intArg(name: string): number | undefined {
  const raw = argValue(name);
  if (raw === undefined) return undefined;
  const value = Number.parseInt(raw, 10);
  return Number.isInteger(value) ? value : undefined;
}

async function main(): Promise<void> {
  const force = hasFlag("force");

  if (hasFlag("briefing")) {
    const result = await runCircuitBriefingJob({ force: true });
    if (result.skipped) {
      console.log(`[enrich] briefing skipped: ${result.skipped}.`);
    } else {
      console.log(
        `[enrich] briefing ${result.circuitKey}: ${result.editions} edition(s).`,
      );
    }
    return;
  }

  const seasonYear = intArg("season");
  const round = intArg("round");
  const limit = intArg("limit") ?? 3;

  const result = await runSessionEnrichmentJob({
    force,
    seasonYear,
    round,
    limit,
  });

  console.log(
    `[enrich] ${result.processed}/${result.candidates} session(s), ${result.blocks} block(s), ${result.failed} failure(s), ${result.skipped} skipped.`,
  );
}

main()
  .catch((error) => {
    console.error(
      "[enrich] failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
