import { getCurrentUser } from "@/lib/auth/current-user";
import { getSeasonVersion } from "@/lib/season-version";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const YEAR_PATTERN = /^\d{4}$/;

/** Polled by open pages: one indexed read, no rate-limit write. */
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

  return Response.json(
    { version: await getSeasonVersion(Number.parseInt(year, 10)) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
