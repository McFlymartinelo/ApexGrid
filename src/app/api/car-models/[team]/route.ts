import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import { getCurrentUser } from "@/lib/auth/current-user";
import { EXTERNAL_MODELS } from "@/lib/car-3d/external-models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** External 3D cars, for signed-in players only. 404 = our own car is shown. */
export async function GET(
  request: Request,
  context: { params: Promise<{ team: string }> },
): Promise<Response> {
  const viewer = await getCurrentUser();
  if (!viewer) return new Response(null, { status: 401 });

  const { team } = await context.params;
  if (!Object.keys(EXTERNAL_MODELS).includes(team.toUpperCase())) {
    return new Response(null, { status: 404 });
  }

  const file = path.join(
    /* turbopackIgnore: true */ process.cwd(),
    "car-models",
    `${team.toLowerCase()}.glb`,
  );
  const info = await stat(file).catch(() => null);
  if (!info) return new Response(null, { status: 404 });

  // Weak: Next.js gzips the body on the way out.
  const etag = `W/"${info.size}-${Math.round(info.mtimeMs)}"`;
  const headers = new Headers({
    "Cache-Control": "private, max-age=86400",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
  });
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }

  headers.set("Content-Type", "model/gltf-binary");
  return new Response(new Uint8Array(await readFile(file)), { headers });
}
