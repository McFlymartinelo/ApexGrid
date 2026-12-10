import { getDbClient } from "../db";
import { LIVE_NOTIFY_CHANNEL, type LiveNotify } from "./sse";

/**
 * Worker → app bridge. The payload is deliberately tiny: the SSE route reads
 * the authoritative snapshot from the `live_*` tables.
 */
export async function notifyLiveUpdate(notify: LiveNotify): Promise<void> {
  try {
    await getDbClient().notify(
      LIVE_NOTIFY_CHANNEL,
      JSON.stringify(notify),
    );
  } catch (error) {
    console.error(
      "[live] NOTIFY failed:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}
