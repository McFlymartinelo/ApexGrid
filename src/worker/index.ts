import cron, { type ScheduledTask } from "node-cron";

import { closeDb } from "@/lib/db";
import { f1LiveEnabled } from "@/lib/flags";
import {
  closeAdvisoryLockClient,
  withAdvisoryLock,
} from "@/lib/jobs/advisory-lock";
import { runCircuitInsightsJob } from "@/lib/jobs/insights";
import { runCircuitBriefingJob } from "@/lib/jobs/briefing";
import { runSessionEnrichmentJob } from "@/lib/jobs/enrichment";
import { runF1LiveJob } from "@/lib/jobs/f1-live";
import { runLiveJob } from "@/lib/jobs/live";
import { runLockJob } from "@/lib/jobs/lock";
import { purgeExpiredAuthData } from "@/lib/jobs/purge";
import { runPracticeJob } from "@/lib/jobs/practice";
import { runReminderJob } from "@/lib/jobs/reminders";
import { runResultsJob } from "@/lib/jobs/results";
import { syncCalendar } from "@/lib/sync/calendar-sync";
import { syncStandings } from "@/lib/sync/standings-sync";

const LOCKS = {
  calendar: 1001,
  lock: 1002,
  results: 1003,
  reminders: 1004,
  insights: 1005,
  live: 1006,
  practice: 1007,
  enrichment: 1008,
  briefing: 1009,
  f1Live: 1010,
} as const;

async function calendarTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.calendar, "calendar sync", async () => {
    const result = await syncCalendar();
    if (result.skipped) {
      console.info(`[worker] calendar sync skipped: ${result.skipped}.`);
      return;
    }
    console.info(
      `[worker] calendar ${result.seasonYear}: ${result.grandsPrix} GP, ${result.sessions} new sessions, ${result.drivers} drivers, ${result.headshots} headshots.`,
    );
    for (const warning of result.warnings) {
      console.warn(`[worker] calendar warning: ${warning}`);
    }

    const standings = await syncStandings(result.seasonYear).catch(
      (error: unknown) => {
        console.warn(
          `[worker] standings sync failed: ${
            error instanceof Error ? error.message : "unknown error"
          }`,
        );
        return null;
      },
    );
    if (standings) {
      if (standings.skipped) {
        console.info(`[worker] standings skipped: ${standings.skipped}.`);
      } else {
        console.info(
          `[worker] standings R${standings.round}: ${standings.drivers} driver(s), ${standings.constructors} constructor(s).`,
        );
      }
      for (const warning of standings.warnings) {
        console.warn(`[worker] standings warning: ${warning}`);
      }
    }

    const purged = await purgeExpiredAuthData();
    if (purged.challenges > 0 || purged.rateLimits > 0) {
      console.info(
        `[worker] purge: ${purged.challenges} challenge(s), ${purged.rateLimits} rate-limit window(s).`,
      );
    }
  });
}

async function lockTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.lock, "lock", async () => {
    const result = await runLockJob();
    if (result.locked > 0) {
      console.info(`[worker] locked ${result.locked} session(s).`);
    }
  });
}

async function resultsTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.results, "results & scoring", async () => {
    const result = await runResultsJob();
    if (result.processed > 0) {
      console.info(
        `[worker] results: ${result.processed} processed, ${result.scored} scored, ${result.finalized} final, ${result.incomplete} incomplete.`,
      );
    }
  });
}

async function insightsTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.insights, "circuit insights", async () => {
    const result = await runCircuitInsightsJob();
    if (result.circuits > 0) {
      console.info(
        `[worker] circuit insights: ${result.refreshed}/${result.circuits} refreshed, ${result.failed} failed.`,
      );
    }
  });
}

async function liveTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.live, "live replay", async () => {
    const result = await runLiveJob();
    if (result.skipped) return;
    if (result.message) {
      console.warn(`[worker] live replay ${result.sessionId}: ${result.message}`);
      return;
    }
    if (result.done) {
      console.info(`[worker] live replay finished for ${result.sessionId}.`);
      return;
    }
    if (result.ingest) {
      console.info(
        `[worker] live replay ${result.sessionId}: ${result.ingest.health}, ${result.ingest.scored} score(s), ${result.ingest.leagues} league(s).`,
      );
    }
  });
}

const f1LiveAbort = new AbortController();
let f1LiveRunning: Promise<void> | null = null;

/** Lasts as long as the race: the next minutes must not start it again. */
function f1LiveTask(): void {
  if (!f1LiveEnabled() || f1LiveRunning || f1LiveAbort.signal.aborted) return;
  f1LiveRunning = withAdvisoryLock(LOCKS.f1Live, "F1 live", async () => {
    const result = await runF1LiveJob(f1LiveAbort.signal);
    if (!result) return;
    console.info(`[worker] F1 live ${result.sessionId}: ${result.outcome}.`);
  })
    .then(
      () => undefined,
      (error: unknown) => {
        console.error(
          "[worker] F1 live failed:",
          error instanceof Error ? error.message : "unknown error",
        );
      },
    )
    .finally(() => {
      f1LiveRunning = null;
    });
}

async function practiceTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.practice, "practice results", async () => {
    const result = await runPracticeJob();
    if (result.candidates === 0) return;
    console.info(
      `[worker] practice results: ${result.synced}/${result.candidates} GP synced.`,
    );
    for (const warning of result.warnings) {
      console.warn(`[worker] practice warning: ${warning}`);
    }
  });
}

async function remindersTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.reminders, "reminders", async () => {
    const result = await runReminderJob();
    if (result.skippedNoVapid) {
      console.warn("[worker] reminders skipped: VAPID keys are not configured.");
      return;
    }
    if (result.morning + result.starts + result.scores > 0) {
      console.info(
        `[worker] reminders: ${result.morning} morning, ${result.starts} start, ${result.scores} score push(es).`,
      );
    }
  });
}

async function enrichmentTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.enrichment, "session enrichment", async () => {
    const result = await runSessionEnrichmentJob();
    if (result.processed === 0) return;
    console.info(
      `[worker] race-intel: ${result.processed} session(s), ${result.blocks} block(s), ${result.failed} failure(s).`,
    );
  });
}

async function briefingTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.briefing, "circuit briefing", async () => {
    const result = await runCircuitBriefingJob();
    if (result.skipped) return;
    console.info(
      `[worker] briefing ${result.circuitKey}: ${result.editions} edition(s).`,
    );
  });
}

const tasks: ScheduledTask[] = [
  cron.schedule("0 3 * * *", calendarTask, { timezone: "UTC" }),
  cron.schedule("* * * * *", lockTask, { timezone: "UTC" }),
  cron.schedule("*/15 * * * *", resultsTask, { timezone: "UTC" }),
  cron.schedule("*/5 * * * *", remindersTask, { timezone: "UTC" }),
  cron.schedule("0 4 * * 1", insightsTask, { timezone: "UTC" }),
  cron.schedule("*/15 * * * *", liveTask, { timezone: "UTC" }),
  cron.schedule("* * * * *", f1LiveTask, { timezone: "UTC" }),
  // Just before the results job, which scores sprint qualifying from it.
  cron.schedule("10-59/15 * * * *", practiceTask, { timezone: "UTC" }),
  cron.schedule("*/20 * * * *", enrichmentTask, { timezone: "UTC" }),
  cron.schedule("0 5 * * *", briefingTask, { timezone: "UTC" }),
];

console.info(
  "[worker] started — calendar daily 03:00 UTC, lock every minute, results/live replay every 15 min, reminders every 5 min, practice results every 15 min, race-intel enrichment every 20 min, circuit insights weekly (Monday 04:00 UTC), briefing daily 05:00 UTC.",
);
console.info(
  `[worker] F1 live timing ${f1LiveEnabled() ? "enabled, checked every minute" : "disabled (F1_LIVE_ENABLED)"}.`,
);

// Catch up on a fresh install (calendar), on sessions that may have locked
// while the worker was down, and on practice results missing from the DB.
setTimeout(() => {
  void calendarTask();
  void lockTask();
  void practiceTask();
  void enrichmentTask();
  void briefingTask();
  f1LiveTask();
}, 1500);

let stopping = false;

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.info(`[worker] ${signal} received, shutting down.`);
  for (const task of tasks) task.stop();
  f1LiveAbort.abort();
  await f1LiveRunning;
  await closeAdvisoryLockClient();
  await closeDb();
  process.exit(0);
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
