/**
 * Shrinks downloaded Sketchfab cars into car-models/<team>.glb:
 *   npm run car:models -- "F:/Modeles 3D/F1/2026"
 * Beyond 0.0002 of simplification, the rims buckle and small logos vanish.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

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

async function convert([team, name]) {
  // Several versions of a car: the heaviest has the best textures.
  const file = files.filter((f) => name.test(f)).sort((a, b) => size(b) - size(a))[0];
  if (!file) return console.log(`${team}: no file`);
  const glb = path.join(out, `${team}.glb`);
  await optimize(path.join(source, file), glb);
  console.log(`${team}: ${file}, ${(size(file) / 1e6).toFixed(1)} → ${(statSync(glb).size / 1e6).toFixed(2)} MB`);
}

mkdirSync(out, { recursive: true });
const queue = Object.entries(TEAMS);
await Promise.all([1, 2, 3].map(async () => {
  while (queue.length) await convert(queue.shift());
}));
