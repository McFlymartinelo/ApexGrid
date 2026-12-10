import { advanceLiveReplay } from "../live/replay-runner";
import type { LiveIngestResult } from "../live/service";

export type LiveJobResult = {
  skipped?: "NO_SESSION" | "UNKNOWN_FIXTURE";
  sessionId?: string;
  done?: boolean;
  ingest?: LiveIngestResult;
  message?: string;
};

/**
 * V2 Lot C — replay-only live task. Disabled unless `LIVE_REPLAY_SESSION_ID`
 * is explicitly configured; no live OpenF1 call, no credentials.
 */
export async function runLiveJob(): Promise<LiveJobResult> {
  const sessionId = process.env.LIVE_REPLAY_SESSION_ID?.trim();
  if (!sessionId) return { skipped: "NO_SESSION" };

  const fixtureKey =
    process.env.LIVE_REPLAY_FIXTURE?.trim() || "abu-dhabi-2026";

  try {
    const result = await advanceLiveReplay(sessionId, fixtureKey);
    return {
      sessionId,
      done: result.done,
      ingest: result.done ? undefined : result.ingest,
    };
  } catch (error) {
    return {
      sessionId,
      message:
        error instanceof Error ? error.message : "Live replay failed.",
    };
  }
}
