import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { ensureSameOrigin } from "@/lib/http/api";

const bodySchema = z.object({
  endpoint: z.string().url().max(2048),
});

export async function POST(request: Request): Promise<NextResponse> {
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

  try {
    await getDb()
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, user.id),
          eq(pushSubscriptions.endpoint, parsed.data.endpoint),
        ),
      );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(
      "[push] unsubscribe failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
  }
}
