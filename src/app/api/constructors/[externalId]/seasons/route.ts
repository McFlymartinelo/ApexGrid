import { getCurrentUser } from "@/lib/auth/current-user";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { getConstructorSeasonHistory } from "@/lib/constructor-history";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONSTRUCTOR_ID_PATTERN = /^[a-z0-9_]{1,80}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ externalId: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const { externalId } = await context.params;
  if (!CONSTRUCTOR_ID_PATTERN.test(externalId)) {
    return Response.json({ error: "INVALID_CONSTRUCTOR" }, { status: 400 });
  }

  const rate = await createDrizzleRateLimiter(getDb()).consume({
    key: `constructor-history:${user.id}`,
    limit: 30,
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

  try {
    const history = await getConstructorSeasonHistory(externalId);
    return Response.json(history, {
      // A partial career is retried on the next open instead of being pinned
      // for five minutes by the browser cache.
      headers: {
        "Cache-Control": history.partial
          ? "private, no-store"
          : "private, max-age=300",
      },
    });
  } catch {
    return Response.json({ error: "HISTORY_UNAVAILABLE" }, { status: 502 });
  }
}
