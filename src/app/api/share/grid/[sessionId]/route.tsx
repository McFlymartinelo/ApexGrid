import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { getCurrentUser } from "@/lib/auth/current-user";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { getDb } from "@/lib/db";
import {
  getShareCardData,
  parseShareCardFormat,
} from "@/lib/share-card";
import {
  renderShareCardImage,
  type EmbeddedFont,
} from "@/lib/share-card-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let fontCache: EmbeddedFont[] | null = null;

async function loadFonts(): Promise<EmbeddedFont[]> {
  if (fontCache) return fontCache;

  const dir = join(process.cwd(), "public", "fonts");
  const [interRegular, interBold, monoRegular, monoBold] = await Promise.all([
    readFile(join(dir, "Inter-Regular.ttf")),
    readFile(join(dir, "Inter-Bold.ttf")),
    readFile(join(dir, "JetBrainsMono-Regular.ttf")),
    readFile(join(dir, "JetBrainsMono-Bold.ttf")),
  ]);

  const toArrayBuffer = (buffer: Buffer): ArrayBuffer =>
    buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ) as ArrayBuffer;

  fontCache = [
    {
      name: "Inter",
      data: toArrayBuffer(interRegular),
      weight: 400,
      style: "normal",
    },
    {
      name: "Inter",
      data: toArrayBuffer(interBold),
      weight: 700,
      style: "normal",
    },
    {
      name: "JetBrains Mono",
      data: toArrayBuffer(monoRegular),
      weight: 400,
      style: "normal",
    },
    {
      name: "JetBrains Mono",
      data: toArrayBuffer(monoBold),
      weight: 700,
      style: "normal",
    },
  ];
  return fontCache;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const { sessionId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) {
    return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const url = new URL(request.url);
  const format = parseShareCardFormat(url.searchParams.get("format"));
  const leagueId = url.searchParams.get("league");

  const rate = await createDrizzleRateLimiter(getDb()).consume({
    key: `share-grid:${user.id}`,
    limit: 30,
    windowSeconds: 60 * 60,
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

  const data = await getShareCardData({
    viewerId: user.id,
    sessionId,
    leagueId,
  });
  if (!data) {
    return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  try {
    const fonts = await loadFonts();
    const image = renderShareCardImage(data, format, fonts);
    image.headers.set(
      "Content-Disposition",
      `inline; filename="apex-grid-${sessionId}.png"`,
    );
    return image;
  } catch (error) {
    console.error(
      "[share] image generation failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return Response.json({ error: "IMAGE_FAILED" }, { status: 500 });
  }
}
