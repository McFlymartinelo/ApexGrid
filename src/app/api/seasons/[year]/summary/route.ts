import { getCurrentUser } from "@/lib/auth/current-user";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { getDb } from "@/lib/db";
import { getSeasonSummary } from "@/lib/season-summary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const YEAR_PATTERN = /^\d{4}$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ year: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const { year } = await context.params;
  if (!YEAR_PATTERN.test(year)) {
    return Response.json({ error: "INVALID_SEASON" }, { status: 400 });
  }

  const rate = await createDrizzleRateLimiter(getDb()).consume({
    key: `season-summary:${user.id}`,
    limit: 60,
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
    const summary = await getSeasonSummary(Number.parseInt(year, 10));
    if (!summary) {
      return Response.json({ error: "SEASON_NOT_FOUND" }, { status: 404 });
    }
    const currentYear = new Date().getUTCFullYear();
    return Response.json(summary, {
      headers: {
        // A completed season never changes; the live one is refreshed often.
        "Cache-Control":
          Number.parseInt(year, 10) < currentYear
            ? "private, max-age=86400"
            : "private, max-age=300",
      },
    });
  } catch {
    return Response.json({ error: "SEASON_UNAVAILABLE" }, { status: 502 });
  }
}
