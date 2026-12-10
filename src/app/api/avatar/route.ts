import { eq } from "drizzle-orm";

import { getCurrentUser } from "@/lib/auth/current-user";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { getDb } from "@/lib/db";
import { userAvatars, users } from "@/lib/db/schema";
import { ensureSameOrigin } from "@/lib/http/api";
import { AVATAR_MAX_BYTES, checkAvatarUpload } from "@/lib/profile-avatar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Uploads the caller's own photo (raw JPEG body, already resized client-side). */
export async function POST(request: Request): Promise<Response> {
  const csrf = ensureSameOrigin(request);
  if (csrf) return csrf;

  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > AVATAR_MAX_BYTES) {
    return Response.json({ error: "TOO_LARGE" }, { status: 413 });
  }

  const db = getDb();
  const rate = await createDrizzleRateLimiter(db).consume({
    key: `avatar-upload:${user.id}`,
    limit: 10,
    windowSeconds: 3600,
    now: new Date(),
  });
  if (!rate.allowed) {
    return Response.json(
      { error: "RATE_LIMITED" },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const bytes = new Uint8Array(await request.arrayBuffer());
  const check = checkAvatarUpload(bytes);
  if (!check.ok) {
    return Response.json(
      { error: check.error },
      { status: check.error === "TOO_LARGE" ? 413 : 400 },
    );
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .insert(userAvatars)
      .values({ userId: user.id, data: Buffer.from(bytes), updatedAt: now })
      .onConflictDoUpdate({
        target: userAvatars.userId,
        set: { data: Buffer.from(bytes), updatedAt: now },
      });
    await tx
      .update(users)
      .set({ avatarUpdatedAt: now })
      .where(eq(users.id, user.id));
  });

  return Response.json({ ok: true, version: now.getTime() });
}

/** Removes the caller's photo and falls back to initials. */
export async function DELETE(request: Request): Promise<Response> {
  const csrf = ensureSameOrigin(request);
  if (csrf) return csrf;

  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });

  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.delete(userAvatars).where(eq(userAvatars.userId, user.id));
    await tx
      .update(users)
      .set({ avatarUpdatedAt: null })
      .where(eq(users.id, user.id));
  });
  return Response.json({ ok: true });
}
