import { eq } from "drizzle-orm";

import { getCurrentUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { userAvatars } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

/** Photos are visible to signed-in players only. `?v=` busts the cache. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string }> },
): Promise<Response> {
  const viewer = await getCurrentUser();
  if (!viewer) return new Response(null, { status: 401 });

  const { userId } = await context.params;
  if (!UUID_PATTERN.test(userId)) return new Response(null, { status: 404 });

  const [row] = await getDb()
    .select({ data: userAvatars.data })
    .from(userAvatars)
    .where(eq(userAvatars.userId, userId))
    .limit(1);
  if (!row) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(row.data), {
    headers: {
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
