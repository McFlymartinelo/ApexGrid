import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

// @ts-expect-error untyped build script
import { bakeOcclusion } from "../scripts/model-occlusion.mjs";

/** Horizontal squares facing up, as [half width, height], one mesh each. */
function glb(squares: [number, number][], materials: object[] = [{}, {}]) {
  const json = {
    asset: { version: "2.0" },
    scenes: [{ nodes: squares.map((_, i) => i) }],
    nodes: squares.map((_, i) => ({ mesh: i })),
    meshes: squares.map((_, i) => ({
      primitives: [
        { attributes: { POSITION: 3 * i, NORMAL: 3 * i + 1 }, indices: 3 * i + 2, material: i },
      ],
    })),
    materials,
    accessors: [] as object[],
    bufferViews: [] as object[],
    buffers: [{ byteLength: 0 }],
  };
  const chunks: Buffer[] = [];
  let byteOffset = 0;
  const add = (data: Float32Array | Uint32Array, type: string, count: number) => {
    const bytes = Buffer.from(data.buffer);
    json.bufferViews.push({ buffer: 0, byteOffset, byteLength: bytes.length });
    json.accessors.push({
      bufferView: json.bufferViews.length - 1,
      componentType: data instanceof Float32Array ? 5126 : 5125,
      count,
      type,
    });
    chunks.push(bytes);
    byteOffset += bytes.length;
  };
  for (const [w, y] of squares) {
    add(new Float32Array([-w, y, -w, -w, y, w, w, y, w, w, y, -w]), "VEC3", 4);
    add(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), "VEC3", 4);
    add(new Uint32Array([0, 1, 2, 0, 2, 3]), "SCALAR", 6);
  }
  json.buffers = [{ byteLength: byteOffset }];
  const text = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.write("glTF", 0, "latin1");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + padded.length + byteOffset, 8);
  head.writeUInt32LE(padded.length, 12);
  head.write("JSON", 16, "latin1");
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(byteOffset, 0);
  bin.write("BIN\0", 4, "latin1");
  return Buffer.concat([head, padded, bin, ...chunks]);
}

const parse = (file: string) => {
  const bytes = readFileSync(file);
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
};

describe("bakeOcclusion", () => {
  let folder: string, file: string;
  beforeEach(() => {
    folder = mkdtempSync(path.join(tmpdir(), "occlusion-"));
    file = path.join(folder, "car.glb");
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  it("darkens what is under a roof, not the roof", () => {
    writeFileSync(file, glb([[20, 0], [100, 15]]));
    const [floor, roof] = bakeOcclusion(file);
    expect(Math.max(...floor)).toBeLessThan(0.3);
    expect(Math.min(...roof)).toBeGreaterThan(0.95);
  });

  it("casts no shade from glass", () => {
    writeFileSync(file, glb([[20, 0], [100, 15]], [{}, { alphaMode: "BLEND" }]));
    const [floor] = bakeOcclusion(file);
    expect(Math.min(...floor)).toBeGreaterThan(0.95);
  });

  it("gives every vertex a value, once, however often it runs", () => {
    writeFileSync(file, glb([[20, 0], [100, 15]]));
    bakeOcclusion(file);
    const first = readFileSync(file);
    const { accessors, meshes } = parse(file);
    for (const { primitives } of meshes)
      expect(accessors[primitives[0].attributes._AO]).toMatchObject({ count: 4, type: "SCALAR" });
    bakeOcclusion(file);
    expect(readFileSync(file).equals(first)).toBe(true);
  });
});
