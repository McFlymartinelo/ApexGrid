import { and, eq, lte } from "drizzle-orm";

import { getDb } from "../db";
import { sessions } from "../db/schema";

export type LockJobResult = { locked: number };

/** §6 — locks every OPEN session whose lock_at_utc has been reached. */
export async function runLockJob(
  now: Date = new Date(),
): Promise<LockJobResult> {
  const db = getDb();
  const rows = await db
    .update(sessions)
    .set({ status: "LOCKED" })
    .where(
      and(eq(sessions.status, "OPEN"), lte(sessions.lockAtUtc, now)),
    )
    .returning({ id: sessions.id });

  return { locked: rows.length };
}
