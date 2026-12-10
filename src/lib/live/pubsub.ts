import { getDbClient } from "../db";
import {
  LIVE_NOTIFY_CHANNEL,
  parseLiveNotify,
  type LiveNotify,
} from "./sse";

/**
 * One `LISTEN live_session` connection per Node process, fanned out to SSE
 * clients by session id. The worker only sends `{ sessionId, version }`.
 */

type Listener = (notify: LiveNotify) => void;

const listeners = new Map<string, Set<Listener>>();
let listening: Promise<void> | null = null;
let listenMeta: { unlisten(): Promise<void> } | null = null;

async function ensureListening(): Promise<void> {
  if (!listening) {
    listening = (async () => {
      const sql = getDbClient();
      listenMeta = await sql.listen(LIVE_NOTIFY_CHANNEL, (payload) => {
        const notify = parseLiveNotify(payload);
        if (!notify) return;
        const subscribed = listeners.get(notify.sessionId);
        if (!subscribed) return;
        for (const listener of subscribed) {
          try {
            listener(notify);
          } catch (error) {
            console.error(
              "[live] pubsub listener failed:",
              error instanceof Error ? error.message : "unknown error",
            );
          }
        }
      });
    })().catch((error) => {
      listening = null;
      throw error;
    });
  }
  return listening;
}

export async function subscribeLive(
  sessionId: string,
  listener: Listener,
): Promise<() => void> {
  await ensureListening();

  const set = listeners.get(sessionId) ?? new Set<Listener>();
  set.add(listener);
  listeners.set(sessionId, set);

  return () => {
    const current = listeners.get(sessionId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) listeners.delete(sessionId);
  };
}

/** Graceful shutdown (tests or worker stop). */
export async function closeLivePubSub(): Promise<void> {
  listeners.clear();
  if (listenMeta) {
    try {
      await listenMeta.unlisten();
    } catch (error) {
      console.error(
        "[live] unlisten failed:",
        error instanceof Error ? error.message : "unknown error",
      );
    }
    listenMeta = null;
  }
  listening = null;
}
