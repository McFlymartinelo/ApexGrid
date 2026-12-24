/**
 * Bakes the ambient occlusion of the 3D car (one base64 character per source
 * vertex, averaged over three body shapes). Run after any geometry change:
 *   npm run car:ao
 */
import { writeFileSync } from "node:fs";

import { buildCar } from "../src/lib/car-3d/geometry.mjs";

const N = 120,
  R = 512,
  EXT = 310,
  EN = new Set(["ice", "turbo", "mguk", "batt", "box"]);
let sum, cnt, tot;
const cars = ["MER", "RBR", "AST"];
for (const k of cars)
  for (const eng of [0, 1]) {
    const G = buildCar(k, { ep: "#111111" });
    if (tot && tot !== G._n)
      throw new Error("Vertex count differs between teams");
    tot = G._n;
    sum ??= new Float64Array(tot);
    cnt ??= new Float64Array(tot);
    const gs = Object.keys(G).filter(
      (g) => g !== "_n" && (eng ? g !== "body" : !EN.has(g)),
    );
    const acc = {};
    for (const g of gs)
      acc[g] = [0, 1, 2, 3].map(() => new Float32Array(G[g].b.length));
    const add = (d, w) => {
      const l = Math.hypot(...d);
      d = d.map((v) => v / l);
      let u = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let a = [
        d[1] * u[2] - d[2] * u[1],
        d[2] * u[0] - d[0] * u[2],
        d[0] * u[1] - d[1] * u[0],
      ];
      const al = Math.hypot(...a);
      a = a.map((v) => v / al);
      const b = [
        d[1] * a[2] - d[2] * a[1],
        d[2] * a[0] - d[0] * a[2],
        d[0] * a[1] - d[1] * a[0],
      ];
      const Z = new Float32Array(R * R).fill(-1e9),
        pr = {};
      for (const g of gs) {
        const p = G[g].p,
          n = p.length / 3,
          q = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const x = p[i * 3],
            y = p[i * 3 + 1],
            z = p[i * 3 + 2];
          q[i * 3] = (((x * a[0] + y * a[1] + z * a[2]) / EXT) * 0.5 + 0.5) * R;
          q[i * 3 + 1] =
            (((x * b[0] + y * b[1] + z * b[2]) / EXT) * 0.5 + 0.5) * R;
          q[i * 3 + 2] = x * d[0] + y * d[1] + z * d[2];
        }
        pr[g] = q;
        const I = G[g].i;
        for (let f = 0; f < I.length; f += 3) {
          const A = I[f] * 3,
            B = I[f + 1] * 3,
            C = I[f + 2] * 3,
            ax = q[A],
            ay = q[A + 1],
            bx = q[B],
            by = q[B + 1],
            cx = q[C],
            cy = q[C + 1],
            ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
          if (Math.abs(ar) < 1e-6) continue;
          const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
            x1 = Math.min(R - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)),
            y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)),
            y1 = Math.min(R - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
          for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
              const X = x + 0.5,
                Y = y + 0.5,
                w0 = ((bx - X) * (cy - Y) - (by - Y) * (cx - X)) / ar,
                w1 = ((cx - X) * (ay - Y) - (cy - Y) * (ax - X)) / ar,
                w2 = 1 - w0 - w1;
              if (w0 < 0 || w1 < 0 || w2 < 0) continue;
              const v = w0 * q[A + 2] + w1 * q[B + 2] + w2 * q[C + 2];
              if (v > Z[y * R + x]) Z[y * R + x] = v;
            }
        }
      }
      for (const g of gs) {
        const q = pr[g],
          n = G[g].n,
          A = acc[g],
          fl = G[g].f;
        for (let i = 0; i < fl.length; i++) {
          let c = n[i * 3] * d[0] + n[i * 3 + 1] * d[1] + n[i * 3 + 2] * d[2],
            e = 0,
            o = 1.4;
          if (c < 0 && !fl[i]) {
            c = -c;
            e = 2;
            o = -o;
          }
          if (c <= 0.02) continue;
          const s = A[e],
            t = A[e + 1];
          t[i] += c;
          const x = Math.floor(
              q[i * 3] +
                (((n[i * 3] * a[0] +
                  n[i * 3 + 1] * a[1] +
                  n[i * 3 + 2] * a[2]) *
                  o) /
                  EXT) *
                  0.5 *
                  R,
            ),
            y = Math.floor(
              q[i * 3 + 1] +
                (((n[i * 3] * b[0] +
                  n[i * 3 + 1] * b[1] +
                  n[i * 3 + 2] * b[2]) *
                  o) /
                  EXT) *
                  0.5 *
                  R,
            );
          if (
            x < 0 ||
            y < 0 ||
            x >= R ||
            y >= R ||
            Z[y * R + x] < q[i * 3 + 2] + c * 1.4 + 1.2
          )
            s[i] += c * w;
        }
      }
    };
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N,
        r = Math.sqrt(1 - y * y),
        a = i * 2.399963;
      add([r * Math.cos(a), y, r * Math.sin(a)], y > 0 ? 1 : 0.45);
    }
    for (const g of gs)
      if (EN.has(g) === !!eng) {
        const b = G[g].b,
          [s, t, s2, t2] = acc[g];
        for (let i = 0; i < b.length; i++) {
          sum[b[i]] += Math.max(
            t[i] ? s[i] / t[i] : 0,
            t2[i] ? s2[i] / t2[i] : 0,
          );
          cnt[b[i]]++;
        }
      }
  }
const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
let o = "";
for (let i = 0; i < tot; i++)
  o +=
    A[Math.min(63, Math.round(Math.sqrt(cnt[i] ? sum[i] / cnt[i] : 1) * 63))];
writeFileSync(
  new URL("../src/lib/car-3d/ambient-occlusion.mjs", import.meta.url),
  `// Generated by scripts/car-ambient-occlusion.mjs, do not edit.\nexport const AMBIENT_OCCLUSION =\n  "${o}";\n`,
);
console.log(
  tot,
  (sum.reduce((a, b) => a + b) / cnt.reduce((a, b) => a + b)).toFixed(3),
);
