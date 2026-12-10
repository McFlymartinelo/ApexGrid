import { getCurrentUser } from "@/lib/auth/current-user";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { getDb } from "@/lib/db";
import { buildLiveEvents } from "@/lib/live/events";
import { subscribeLive } from "@/lib/live/pubsub";
import { formatSseEvent, parseLastEventId } from "@/lib/live/sse";
import {
  getLiveLeaderboardView,
  type LiveViewReason,
} from "@/lib/live/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CONNECTIONS_PER_USER = 3;
const HEARTBEAT_MS = 20_000;
const POLL_FALLBACK_MS = 15_000;
const EVENT_MIN_INTERVAL_MS = 1_000;
const STREAM_RATE_LIMIT = 30;

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

const globalStore = globalThis as {
  __apexLiveConnections?: Map<string, number>;
};
const connections =
  globalStore.__apexLiveConnections ?? new Map<string, number>();
globalStore.__apexLiveConnections = connections;

function jsonError(
  error:
    | LiveViewReason
    | "UNAUTHENTICATED"
    | "INVALID_INPUT"
    | "RATE_LIMITED"
    | "TOO_MANY_CONNECTIONS",
  status: number,
  retryAfterSeconds?: number,
): Response {
  return Response.json(
    { error },
    {
      status,
      headers: retryAfterSeconds
        ? { "Retry-After": String(retryAfterSeconds) }
        : undefined,
    },
  );
}

function reasonStatus(reason: LiveViewReason): number {
  if (reason === "SESSION_NOT_FOUND" || reason === "NO_LIVE_STATE") {
    return 404;
  }
  if (reason === "NOT_LIVE_SESSION") return 400;
  return 403;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError("UNAUTHENTICATED", 401);

  const { id: sessionId } = await context.params;
  const url = new URL(request.url);
  const leagueId = url.searchParams.get("leagueId") ?? "";

  if (
    !UUID_PATTERN.test(sessionId) ||
    !UUID_PATTERN.test(leagueId)
  ) {
    return jsonError("INVALID_INPUT", 400);
  }

  const rate = await createDrizzleRateLimiter(getDb()).consume({
    key: `live-stream-open:${user.id}`,
    limit: STREAM_RATE_LIMIT,
    windowSeconds: 60,
    now: new Date(),
  });
  if (!rate.allowed) {
    return jsonError("RATE_LIMITED", 429, rate.retryAfterSeconds);
  }

  const active = connections.get(user.id) ?? 0;
  if (active >= MAX_CONNECTIONS_PER_USER) {
    return jsonError("TOO_MANY_CONNECTIONS", 429, 30);
  }

  const initial = await getLiveLeaderboardView({
    sessionId,
    leagueId,
    viewerId: user.id,
  });
  if (!initial.ok) {
    return jsonError(initial.reason, reasonStatus(initial.reason));
  }

  connections.set(user.id, active + 1);

  let released = false;
  const releaseConnection = () => {
    if (released) return;
    released = true;
    const current = connections.get(user.id) ?? 1;
    connections.set(user.id, Math.max(0, current - 1));
  };
  let cleanupStream: (() => void) | null = null;

  const encoder = new TextEncoder();
  let closed = false;
  let previous = initial.snapshot;
  let lastEventId =
    parseLastEventId(request.headers.get("last-event-id")) ?? 0;
  let lastEventSentAt = 0;
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let reconcileTimer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const close = () => {
        if (closed) return;
        closed = true;
        unsubscribe?.();
        if (heartbeat) clearInterval(heartbeat);
        if (pollTimer) clearInterval(pollTimer);
        if (reconcileTimer) clearInterval(reconcileTimer);
        request.signal.removeEventListener("abort", onAbort);
        releaseConnection();
        cleanupStream = null;
        try {
          controller.close();
        } catch {
          // Already closed by the client.
        }
      };

      cleanupStream = close;
      const onAbort = () => close();
      request.signal.addEventListener("abort", onAbort);

      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          close();
        }
      };

      const sendEvent = (event: string, data: unknown, id: number) => {
        send(formatSseEvent({ id, event, data }));
      };

      const sendStreamError = (reason: string) => {
        send(
          formatSseEvent({
            event: "stream_error",
            data: { reason },
          }),
        );
      };

      send(`retry: ${POLL_FALLBACK_MS}\n\n`);
      sendEvent("snapshot", previous, previous.version);
      lastEventId = Math.max(lastEventId, previous.version);
      heartbeat = setInterval(() => send(": heartbeat\n\n"), HEARTBEAT_MS);

      const applyUpdate = async (version?: number) => {
        if (closed) return;
        if (version !== undefined && version <= lastEventId) return;

        const view = await getLiveLeaderboardView({
          sessionId,
          leagueId,
          viewerId: user.id,
        });
        if (!view.ok) {
          sendStreamError(view.reason);
          return;
        }

        const current = view.snapshot;
        const ranksChanged = current.members.some((member) => {
          const before = previous.members.find(
            (entry) => entry.userId === member.userId,
          );
          return before?.rank !== member.rank;
        });

        sendEvent("snapshot", current, current.version);
        if (ranksChanged) {
          sendEvent("rank_update", { members: current.members }, current.version);
        }

        const now = Date.now();
        if (now - lastEventSentAt >= EVENT_MIN_INTERVAL_MS) {
          const events = buildLiveEvents(previous, current);
          if (events.length > 0) {
            lastEventSentAt = now;
            for (const event of events) {
              sendEvent("event", event, current.version);
            }
          }
        }

        previous = current;
        lastEventId = Math.max(lastEventId, current.version);
      };

      // Safety net if a NOTIFY is lost (LISTEN reconnect, proxy hiccup).
      reconcileTimer = setInterval(() => {
        void applyUpdate();
      }, 30_000);

      try {
        const off = await subscribeLive(sessionId, (notify) => {
          void applyUpdate(notify.version);
        });
        if (closed) off();
        else unsubscribe = off;
      } catch (error) {
        console.error(
          "[live] LISTEN failed, falling back to server polling:",
          error instanceof Error ? error.message : "unknown error",
        );
        sendStreamError("LISTEN_UNAVAILABLE");
        pollTimer = setInterval(() => {
          void applyUpdate();
        }, POLL_FALLBACK_MS);
      }
    },
    cancel() {
      cleanupStream?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
