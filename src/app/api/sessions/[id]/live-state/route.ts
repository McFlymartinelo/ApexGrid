import { getCurrentUser } from "@/lib/auth/current-user";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { getDb } from "@/lib/db";
import {
  getLiveLeaderboardView,
  type LiveViewReason,
} from "@/lib/live/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;
const POLL_RATE_LIMIT = 60;

function reasonStatus(reason: LiveViewReason): number {
  if (reason === "SESSION_NOT_FOUND" || reason === "NO_LIVE_STATE") {
    return 404;
  }
  if (reason === "NOT_LIVE_SESSION") return 400;
  return 403;
}

/** Polling fallback for the SSE live stream (client switches every 15 s). */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const { id: sessionId } = await context.params;
  const leagueId = new URL(request.url).searchParams.get("leagueId") ?? "";
  if (!UUID_PATTERN.test(sessionId) || !UUID_PATTERN.test(leagueId)) {
    return Response.json({ error: "INVALID_INPUT" }, { status: 400 });
  }

  const rate = await createDrizzleRateLimiter(getDb()).consume({
    key: `live-state-poll:${user.id}`,
    limit: POLL_RATE_LIMIT,
    windowSeconds: 60,
    now: new Date(),
  });
  if (!rate.allowed) {
    return Response.json(
      { error: "RATE_LIMITED" },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      },
    );
  }

  const view = await getLiveLeaderboardView({
    sessionId,
    leagueId,
    viewerId: user.id,
  });
  if (!view.ok) {
    return Response.json(
      { error: view.reason },
      { status: reasonStatus(view.reason) },
    );
  }

  return Response.json(
    { ok: true, snapshot: view.snapshot },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
