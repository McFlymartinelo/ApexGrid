import { f1LiveEnabled } from "../flags";
import {
  findF1LiveSession,
  runF1LiveSession,
  type F1LiveOutcome,
} from "../live/f1/runner";

export type F1LiveJobResult = { sessionId: string; outcome: F1LiveOutcome };

/**
 * Follows the race or sprint in progress and returns when it is over (a couple
 * of hours). Does nothing unless `F1_LIVE_ENABLED=1`.
 */
export async function runF1LiveJob(
  signal: AbortSignal,
): Promise<F1LiveJobResult | null> {
  if (!f1LiveEnabled()) return null;
  const session = await findF1LiveSession();
  if (!session) return null;

  console.info(`[live] following ${session.type} ${session.id}.`);
  const outcome = await runF1LiveSession(session, { signal });
  return { sessionId: session.id, outcome };
}
