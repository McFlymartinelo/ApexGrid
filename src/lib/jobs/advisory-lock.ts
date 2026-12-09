import postgres from "postgres";

import { serverEnv } from "../env";

let client: ReturnType<typeof postgres> | undefined;

function lockClient(): ReturnType<typeof postgres> {
  if (!client) {
    client = postgres(serverEnv().DATABASE_URL, {
      max: 4,
      prepare: false,
      idle_timeout: 0,
    });
  }
  return client;
}

/**
 * PostgreSQL session-level advisory lock (§6). The lock is acquired and
 * released on a dedicated reserved connection, so the Drizzle pool used by the
 * jobs cannot move it to another session.
 */
export async function withAdvisoryLock<T>(
  key: number,
  label: string,
  fn: () => Promise<T>,
): Promise<T | undefined> {
  const reserved = await lockClient().reserve();

  try {
    const [row] = await reserved<{ locked: boolean }[]>`
      select pg_try_advisory_lock(${key}) as locked
    `;
    if (!row?.locked) {
      console.info(`[worker] ${label}: skipped, lock held elsewhere.`);
      return undefined;
    }

    try {
      return await fn();
    } catch (error) {
      console.error(
        `[worker] ${label} failed:`,
        error instanceof Error ? error.message : "unknown error",
      );
      return undefined;
    } finally {
      await reserved`select pg_advisory_unlock(${key})`;
    }
  } finally {
    reserved.release();
  }
}

export async function closeAdvisoryLockClient(): Promise<void> {
  await client?.end({ timeout: 5 });
  client = undefined;
}
