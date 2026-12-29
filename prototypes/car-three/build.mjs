/** Bundles the comparison into one self-contained page: dist/car-three.html. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const bundle = async (entry) => {
  const { outputFiles } = await build({
    entryPoints: [at(entry)],
    bundle: true,
    minify: true,
    format: "esm",
    target: "es2022",
    write: false,
  });
  return outputFiles[0].text;
};
const kb = (text) => `${(gzipSync(text).length / 1000).toFixed(0)} ko gzip`;

const [page, current, three] = await Promise.all(
  ["main.mjs", "../../src/lib/car-3d/renderer.mjs", "../../src/lib/car-3d/studio.mjs"].map(bundle),
);
const out = at("../../dist/car-three.html");
mkdirSync(at("../../dist"), { recursive: true });
writeFileSync(
  out,
  readFileSync(at("index.html"), "utf8").replace(
    "<script>/*BUNDLE*/</script>",
    () => `<script type="module">${page.replaceAll("</script", "<\\/script")}</script>`,
  ),
);
console.log(`${out}\nactuel : ${kb(current)}\nThree.js : ${kb(three)}`);
