import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { sessions } from "@/lib/db/schema";
import { devToolsEnabled } from "@/lib/flags";
import { ensureSameOrigin } from "@/lib/http/api";
import { computeRevealAtUtc } from "@/lib/session-status";

const bodySchema = z.object({
  sessionId: z.string().uuid(),
  status: z.enum(["OPEN", "LOCKED", "LIVE", "PROVISIONAL", "FINAL"]),
});

/**
 * Development-only status simulator (§9). Disabled in production even when
 * NEXT_PUBLIC_DEV_TOOLS=1, and it still requires a signed-in user.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!devToolsEnabled() || process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const csrf = ensureSameOrigin(request);
  if (csrf) return csrf;

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }

  const now = new Date();
  const nextStatus = parsed.data.status;
  const db = getDb();

  const [session] = await db
    .select({
      type: sessions.type,
      startsAtUtc: sessions.startsAtUtc,
      endsAtUtc: sessions.endsAtUtc,
      lockAtUtc: sessions.lockAtUtc,
    })
    .from(sessions)
    .where(eq(sessions.id, parsed.data.sessionId))
    .limit(1);

  if (!session) {
    return NextResponse.json({ error: "SESSION_NOT_FOUND" }, { status: 404 });
  }

  // Reopening a past session must also move its schedule forward: the DB
  // checks require lock <= reveal <= start, and an OPEN status is only
  // effective while lock_at_utc is in the future.
  const lockAtUtc = new Date(now.getTime() + 60 * 60 * 1000);
  const startsAtUtc =
    session.startsAtUtc.getTime() > lockAtUtc.getTime()
      ? session.startsAtUtc
      : new Date(lockAtUtc.getTime() + 60 * 60 * 1000);
  const endsAtUtc =
    session.endsAtUtc.getTime() > startsAtUtc.getTime()
      ? session.endsAtUtc
      : new Date(startsAtUtc.getTime() + 2 * 60 * 60 * 1000);

  await db
    .update(sessions)
    .set(
      nextStatus === "OPEN"
        ? {
            status: "OPEN",
            startsAtUtc,
            endsAtUtc,
            lockAtUtc,
            revealAtUtc: computeRevealAtUtc({
              type: session.type,
              startsAtUtc,
              lockAtUtc,
            }),
            oddsPublishedAt: now,
          }
        : { status: nextStatus },
    )
    .where(eq(sessions.id, parsed.data.sessionId));

  revalidatePath("/gp");
  revalidatePath("/grid");

  return NextResponse.json({ ok: true });
}
