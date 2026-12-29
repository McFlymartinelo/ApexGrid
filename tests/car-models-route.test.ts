import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser }));

import { GET } from "../src/app/api/car-models/[team]/route";

const MODEL = Buffer.from("glTF model");
const root = mkdtempSync(path.join(tmpdir(), "car-models-route-"));

const get = (team: string, headers: Record<string, string> = {}) =>
  GET(new Request("http://localhost/api/car-models/x", { headers }), {
    params: Promise.resolve({ team }),
  });

beforeAll(() => {
  mkdirSync(path.join(root, "car-models"));
  writeFileSync(path.join(root, "car-models/fer.glb"), MODEL);
  writeFileSync(path.join(root, "secret.glb"), "secret");
  vi.spyOn(process, "cwd").mockReturnValue(root);
});
beforeEach(() => getCurrentUser.mockResolvedValue({ id: "player" }));
afterAll(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true });
});

describe("external car models", () => {
  it("refuses visitors who are not signed in", async () => {
    getCurrentUser.mockResolvedValue(null);
    expect((await get("fer")).status).toBe(401);
  });

  it("serves the file, privately cached", async () => {
    const response = await get("fer");
    expect(response.headers.get("cache-control")).toContain("private");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(MODEL);
  });

  it("answers 304 to an unchanged file", async () => {
    const etag = (await get("fer")).headers.get("etag") ?? "";
    expect((await get("fer", { "if-none-match": etag })).status).toBe(304);
  });

  it("answers 404 for a missing file, an unknown team or a path", async () => {
    for (const team of ["mer", "alp", "../secret"]) {
      expect((await get(team)).status).toBe(404);
    }
  });
});
