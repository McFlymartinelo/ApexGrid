/**
 * Shrinks downloaded Sketchfab cars into car-models/<team>.glb:
 *   npm run car:models -- "F:/Modeles 3D/F1/2026"
 * Beyond 0.0002 of simplification, the rims buckle and small logos vanish.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { bakeOcclusion } from "./model-occlusion.mjs";

const TEAMS = {
  mer: /mercedes/i, fer: /ferrari/i, rbr: /red_?bull/i, mcl: /mclaren/i,
  aud: /audi/i, ast: /aston/i, cad: /cadillac/i,
  haa: /haas/i, wil: /williams/i,
};
const source = process.argv[2];
if (!source) throw new Error('Usage: npm run car:models -- "<folder of .glb files>"');
const out = path.resolve("car-models");
const size = (file) => statSync(path.join(source, file)).size;
const files = readdirSync(source).filter((f) => /\.glb$/i.test(f));

const optimize = (input, output) =>
  new Promise((resolve, reject) => {
    const args = ["-y", "@gltf-transform/cli@4", "optimize", input, output,
      "--compress", "quantize", "--texture-compress", "webp",
      "--texture-size", "1024", "--simplify-error", "0.0002"];
    // npx is a .cmd on Windows and needs a shell there, hence the quotes.
    const child = spawn("npx", args.map((a) => `"${a}"`), { shell: true, stdio: ["ignore", "ignore", "inherit"] });
    child.on("error", reject);
    child.on("exit", (code) => (code ? reject(new Error(`${input}: exit ${code}`)) : resolve()));
  });

/**
 * The Haas file prints its wheel covers backwards on the right-hand side. The
 * lettering sits on a round, centred part of the texture: mirroring the texture
 * coordinates of those covers is enough.
 */
function fixHaasWheels(file) {
  const DISC = { u: 0.288, v: 0.322, radius: 0.228 };
  const glb = readFileSync(file);
  const length = glb.readUInt32LE(12);
  const { accessors, bufferViews, materials, meshes } = JSON.parse(glb.subarray(20, 20 + length));
  const hub = materials.findIndex((m) => /wheel_hub/.test(m.name));
  const { attributes, indices } = meshes
    .flatMap((m) => m.primitives)
    .find((p) => p.material === hub);
  const at = (id, type) => {
    const { bufferView, byteOffset = 0, componentType } = accessors[id];
    if (componentType !== type) throw new Error("Haas wheels: unexpected layout");
    const view = bufferViews[bufferView];
    const start = 28 + length + (view.byteOffset ?? 0) + byteOffset;
    return (i, k = 0) => start + i * (view.byteStride ?? 2) + 2 * k;
  };
  const p = at(attributes.POSITION, 5122);
  const t = at(attributes.TEXCOORD_0, 5123);
  const index = at(indices, 5123);
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

  const backwards = new Set();
  for (let i = 0; i < accessors[indices].count; i += 3) {
    const corners = [0, 1, 2].map((k) => glb.readUInt16LE(index(i + k)));
    const uv = corners.map((v) => [0, 1].map((k) => glb.readUInt16LE(t(v, k)) / 65535));
    if (uv.some(([u, v]) => Math.hypot(u - DISC.u, v - DISC.v) > DISC.radius)) continue;
    // As seen from outside the car; the file is stored lying on its back.
    const side = Math.sign(glb.readInt16LE(p(corners[0], 0)));
    const seen = corners.map((v) => [-side * glb.readInt16LE(p(v, 1)), -glb.readInt16LE(p(v, 2))]);
    const image = uv.map(([u, v]) => [u, -v]);
    if (turn(...seen) * turn(...image) < 0) corners.forEach((v) => backwards.add(v));
  }
  for (const v of backwards) {
    const u = glb.readUInt16LE(t(v, 0)) / 65535;
    glb.writeUInt16LE(Math.round((2 * DISC.u - u) * 65535), t(v, 0));
  }
  writeFileSync(file, glb);
  console.log(`haa: ${backwards.size} wheel cover points mirrored`);
}

async function convert([team, name]) {
  // Several versions of a car: the heaviest has the best textures.
  const file = files.filter((f) => name.test(f)).sort((a, b) => size(b) - size(a))[0];
  if (!file) return console.log(`${team}: no file`);
  const glb = path.join(out, `${team}.glb`);
  await optimize(path.join(source, file), glb);
  if (team === "haa") fixHaasWheels(glb);
  bakeOcclusion(glb);
  console.log(`${team}: ${file}, ${(size(file) / 1e6).toFixed(1)} → ${(statSync(glb).size / 1e6).toFixed(2)} MB`);
}

mkdirSync(out, { recursive: true });
const queue = Object.entries(TEAMS);
await Promise.all([1, 2, 3].map(async () => {
  while (queue.length) await convert(queue.shift());
}));
