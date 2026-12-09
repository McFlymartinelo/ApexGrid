import cron, { type ScheduledTask } from "node-cron";

import { closeDb } from "@/lib/db";
import {
  closeAdvisoryLockClient,
  withAdvisoryLock,
} from "@/lib/jobs/advisory-lock";
import { runLockJob } from "@/lib/jobs/lock";
import { purgeExpiredAuthData } from "@/lib/jobs/purge";
import { runReminderJob } from "@/lib/jobs/reminders";
import { runResultsJob } from "@/lib/jobs/results";
import { syncCalendar } from "@/lib/sync/calendar-sync";

const LOCKS = {
  calendar: 1001,
  lock: 1002,
  results: 1003,
  reminders: 1004,
} as const;

async function calendarTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.calendar, "calendar sync", async () => {
    const result = await syncCalendar();
    if (result.skipped) {
      console.info(`[worker] calendar sync skipped: ${result.skipped}.`);
      return;
    }
    console.info(
      `[worker] calendar ${result.seasonYear}: ${result.grandsPrix} GP, ${result.sessions} new sessions, ${result.drivers} drivers.`,
    );
    for (const warning of result.warnings) {
      console.warn(`[worker] calendar warning: ${warning}`);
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

async function remindersTask(): Promise<void> {
  await withAdvisoryLock(LOCKS.reminders, "reminders", async () => {
    const result = await runReminderJob();
    if (result.skippedNoVapid) {
      console.warn("[worker] reminders skipped: VAPID keys are not configured.");
      return;
    }
    if (result.sent > 0) {
      console.info(
        `[worker] reminders: ${result.sent} push(es) for ${result.sessions} session(s).`,
      );
    }
  });
}

const tasks: ScheduledTask[] = [
  cron.schedule("0 3 * * *", calendarTask, { timezone: "UTC" }),
  cron.schedule("* * * * *", lockTask, { timezone: "UTC" }),
  cron.schedule("*/15 * * * *", resultsTask, { timezone: "UTC" }),
  cron.schedule("*/15 * * * *", remindersTask, { timezone: "UTC" }),
];

console.info(
  "[worker] started — calendar daily 03:00 UTC, lock every minute, results/reminders every 15 min.",
);

// Catch up on a fresh install (calendar) and on sessions that may have locked
// while the worker was down.
setTimeout(() => {
  void calendarTask();
  void lockTask();
}, 1500);

let stopping = false;

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.info(`[worker] ${signal} received, shutting down.`);
  for (const task of tasks) task.stop();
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
