import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Liveness + database probe used by the docker-compose healthcheck. */
export async function GET() {
  const pushConfigured = Boolean(
    process.env.VAPID_PUBLIC_KEY?.trim() &&
      process.env.VAPID_PRIVATE_KEY?.trim(),
  );

  try {
    await getDb().execute(sql`select 1`);
    return NextResponse.json({
      status: "ok",
      db: "up",
      push: pushConfigured ? "configured" : "disabled",
    });
  } catch (error) {
    console.error(
      "[health] database probe failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return NextResponse.json(
      {
        status: "degraded",
        db: "down",
        push: pushConfigured ? "configured" : "disabled",
      },
      { status: 503 },
    );
  }
}
