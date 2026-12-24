/**
 * Procedural 2026 F1 car, in centimetres. x > 0 is the driver's right, y is up,
 * z runs from the front axle (0) to the rear axle (340).
 *
 * Material ids (4th colour component): 1 livery picked by slope, 2 livery side,
 * 3 livery top, 4 carbon, 5 rubber, 6 metal, 7 solid gloss, 8 light,
 * 9 driver colour, 10 matt dark, 11 glass, 12 front endplates and floor boards.
 *
 * Any change to the meshes shifts the vertex ids: run `npm run car:ao` after it.
 */
/**
 * nw/nt/nb: nose half-width, tip height, belly height. pw: sidepod half-width.
 * dw: sidepod downwash. uc/ue: undercut depth and end. tube: inlet height.
 * ab: airbox half-width, height, taper. bv: floor board (0 tall panel,
 * 1 long flared panel, 2 stacked slats). fi: how much the sidepod blends into
 * the engine cover. rw: width of the bodywork between the rear wheels.
 */
export const CAR_SHAPES = {
  MER: {
    nw: 11.5,
    nt: 0,
    nb: 3,
    pw: 66,
    dw: -3,
    uc: 1.15,
    ue: 400,
    tube: 0,
    ab: [10.5, 21, 0.35],
    bv: 1,
    fi: 0.35,
    rw: 1,
  },
  FER: {
    nw: 11.5,
    nt: -2,
    nb: -1,
    pw: 67,
    dw: 2,
    uc: 1.05,
    ue: 400,
    tube: -0.5,
    ab: [9.5, 19, 0.85],
    bv: 1,
    fi: 0.95,
    rw: 1.15,
  },
  RBR: {
    nw: 14,
    nt: 0,
    nb: 0,
    pw: 60,
    dw: 9,
    uc: 1,
    ue: 185,
    tube: 1,
    ab: [12, 23, 0.1],
    bv: 2,
    fi: 0.25,
    rw: 0.85,
  },
  MCL: {
    nw: 12,
    nt: -1,
    nb: 2,
    pw: 65,
    dw: 7,
    uc: 1,
    ue: 240,
    tube: 0.3,
    ab: [10.5, 20, 0],
    bv: 0,
    fi: 0.15,
    rw: 0.95,
  },
  RAC: {
    nw: 13.5,
    nt: 0,
    nb: 0,
    pw: 62,
    dw: 6,
    uc: 1,
    ue: 215,
    tube: 0.9,
    ab: [14, 19, 0.3],
    bv: 2,
    fi: 0.3,
    rw: 0.9,
  },
  ALP: {
    nw: 12.5,
    nt: -1,
    nb: 1,
    pw: 64,
    dw: 1,
    uc: 1.05,
    ue: 400,
    tube: 0,
    ab: [11.5, 18, 0],
    bv: 0,
    fi: 0.6,
    rw: 1,
  },
  HAA: {
    nw: 12.5,
    nt: -1,
    nb: 0,
    pw: 64,
    dw: 3,
    uc: 1,
    ue: 330,
    tube: 0,
    ab: [13, 19, 0.25],
    bv: 1,
    fi: 0.8,
    rw: 1,
  },
  AUD: {
    nw: 12.5,
    nt: 0,
    nb: 1,
    pw: 60,
    dw: 4,
    uc: 0.95,
    ue: 300,
    tube: -0.8,
    ab: [11, 21, 0.2],
    bv: 2,
    fi: 0.8,
    rw: 0.95,
  },
  WIL: {
    nw: 12,
    nt: 0,
    nb: 1,
    pw: 65,
    dw: 1,
    uc: 1.1,
    ue: 400,
    tube: 0.2,
    ab: [10.5, 18, 0],
    bv: 0,
    fi: 0.7,
    rw: 1,
  },
  AST: {
    nw: 14.7,
    nt: 0,
    nb: 2,
    pw: 62,
    dw: 5,
    uc: 1.1,
    ue: 400,
    tube: 0.8,
    ab: [9.5, 20, 0.1],
    bv: 2,
    fi: 0.2,
    rw: 0.85,
  },
  CAD: {
    nw: 12.5,
    nt: 0,
    nb: 0,
    pw: 65,
    dw: 6,
    uc: 1,
    ue: 250,
    tube: 0.3,
    ab: [10.5, 20, 0.15],
    bv: 0,
    fi: 0.6,
    rw: 1,
  },
};
export function buildCar(key, L) {
  const S = CAR_SHAPES[key],
    G = {},
    Z0 = 160,
    PI = Math.PI;
  const hex = (h) =>
    [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);
  const K = "#24272D",
    DK = "#08090B",
    CREASE = Math.cos(0.62);
  let base = 0;
  const mesh = (g, V, F, c, m, crease = CREASE, open = false) => {
    const o = G[g] || (G[g] = { p: [], n: [], c: [], i: [], b: [], f: [] }),
      k = hex(c),
      nf = F.length,
      fn = new Float32Array(nf * 3),
      un = new Float32Array(nf * 3),
      adj = V.map(() => []);
    for (let f = 0; f < nf; f++) {
      const A = V[F[f][0]],
        B = V[F[f][1]],
        D = V[F[f][2]],
        a = B[0] - A[0],
        b = B[1] - A[1],
        d = B[2] - A[2],
        e = D[0] - A[0],
        h = D[1] - A[1],
        q = D[2] - A[2],
        x = b * q - d * h,
        y = d * e - a * q,
        z = a * h - b * e,
        l = Math.hypot(x, y, z) || 1;
      fn.set([x, y, z], f * 3);
      un.set([x / l, y / l, z / l], f * 3);
      if (l > 1e-7) F[f].forEach((v) => adj[v].push(f));
    }
    const ct = [0, 1, 2].map((t) => V.reduce((a, b) => a + b[t], 0) / V.length);
    let vol = 0,
      ar = 0;
    for (let f = 0; f < nf; f++) {
      const A = V[F[f][0]],
        w =
          (A[0] - ct[0]) * fn[f * 3] +
          (A[1] - ct[1]) * fn[f * 3 + 1] +
          (A[2] - ct[2]) * fn[f * 3 + 2];
      vol += w;
      ar += Math.abs(w);
    }
    const okv = !open && Math.abs(vol) > ar * 0.25 ? 1 : 0;
    if (vol < 0 && okv) {
      fn.forEach((v, i) => (fn[i] = -v));
      un.forEach((v, i) => (un[i] = -v));
      F = F.map(([a, b, d]) => [a, d, b]);
    }
    const out = V.map(() => []);
    for (let f = 0; f < nf; f++)
      for (const v of F[f]) {
        let x = 0,
          y = 0,
          z = 0;
        for (const e of adj[v])
          if (
            un[e * 3] * un[f * 3] +
              un[e * 3 + 1] * un[f * 3 + 1] +
              un[e * 3 + 2] * un[f * 3 + 2] >
            crease
          ) {
            x += fn[e * 3];
            y += fn[e * 3 + 1];
            z += fn[e * 3 + 2];
          }
        const l = Math.hypot(x, y, z) || 1;
        x /= l;
        y /= l;
        z /= l;
        let r = out[v].find((q) => q[0] * x + q[1] * y + q[2] * z > 0.996);
        if (!r) {
          r = [x, y, z, o.p.length / 3];
          out[v].push(r);
          const P = V[v];
          o.p.push(P[0], P[1], P[2] - Z0);
          o.n.push(x, y, z);
          o.c.push(k[0], k[1], k[2], m);
          o.b.push(base + v);
          o.f.push(okv);
        }
        o.i.push(r[3]);
      }
    base += V.length;
  };
  const cl = (x, a, b) => Math.max(a, Math.min(b, x)),
    st = (a, b, x) => {
      x = cl((x - a) / (b - a), 0, 1);
      return x * x * (3 - 2 * x);
    },
    mix = (a, b, t) => a + (b - a) * t;
  // Monotone interpolation along z, then smoothing of each profile.
  const mono = (Z, Y, z) => {
    const n = Z.length;
    let i = 0;
    while (i < n - 2 && z > Z[i + 1]) i++;
    const d = (j) => (Y[j + 1] - Y[j]) / (Z[j + 1] - Z[j]),
      t = (j) => {
        if (j === 0) return d(0);
        if (j === n - 1) return d(n - 2);
        const a = d(j - 1),
          b = d(j);
        return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
      };
    const h = Z[i + 1] - Z[i],
      s = cl((z - Z[i]) / h, 0, 1),
      s2 = s * s,
      s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * Y[i] +
      (s3 - 2 * s2 + s) * h * t(i) +
      (-2 * s3 + 3 * s2) * Y[i + 1] +
      (s3 - s2) * h * t(i + 1)
    );
  };
  const cr = (a, b, c, d, t) =>
    0.5 *
    (2 * b +
      (c - a) * t +
      (2 * a - 5 * b + 4 * c - d) * t * t +
      (3 * b - a - 3 * c + d) * t * t * t);
  const ringS = (R, k) => {
    const n = R.length,
      o = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < k; j++) {
        const q = j / k,
          a = R[(i + n - 1) % n],
          b = R[i],
          c = R[(i + 1) % n],
          d = R[(i + 2) % n];
        o.push([cr(a[0], b[0], c[0], d[0], q), cr(a[1], b[1], c[1], d[1], q)]);
      }
    return o;
  };
  const lerpSecs = (secs, step) => {
    const Z = secs.map((s) => s[0]),
      N = secs[0][1].length,
      o = [];
    for (let i = 0; i < Z.length - 1; i++) {
      const k = Math.max(1, Math.round((Z[i + 1] - Z[i]) / step));
      for (let j = 0; j < k; j++) o.push(Z[i] + ((Z[i + 1] - Z[i]) * j) / k);
    }
    o.push(Z[Z.length - 1]);
    const ch = [];
    for (let q = 0; q < N; q++)
      ch.push([secs.map((s) => s[1][q][0]), secs.map((s) => s[1][q][1])]);
    return o.map((z) => [
      z,
      ch.map(([X, Y]) => [mono(Z, X, z), mono(Z, Y, z)]),
    ]);
  };
  const loft = (g, secs, c, m, o = {}) => {
    const T = o.raw ? secs : lerpSecs(secs, o.step || 5),
      V = [],
      F = [];
    let R = 0;
    const sg = o.s || 1;
    T.forEach(([z, P]) => {
      const r = ringS(P, o.k || 3);
      R = r.length;
      r.forEach(([x, h]) =>
        V.push([sg * x, h, z + (o.zf ? o.zf(x, h, z) : 0)]),
      );
    });
    for (let j = 0; j < T.length - 1; j++)
      for (let i = 0; i < R; i++) {
        const a = j * R + i,
          b = j * R + ((i + 1) % R);
        F.push([a, a + R, b], [b, a + R, b + R]);
      }
    mesh(g, V, F, c, m);
    const cap = (j, cc, mm) => {
      const v = V.slice(j * R, j * R + R),
        q = [0, 1, 2].map((t) => v.reduce((a, b) => a + b[t], 0) / R),
        f = [];
      v.push(q);
      for (let i = 0; i < R; i++) f.push([i, (i + 1) % R, R]);
      mesh(g, v, f, cc, mm);
    };
    if (o.c0) cap(0, ...o.c0);
    if (o.c1) cap(T.length - 1, ...o.c1);
  };
  const full = (H) =>
    H.concat(
      H.slice(1, -1)
        .reverse()
        .map(([x, h]) => [-x, h]),
    );
  const el = (w, b, t, n = 12, e = 2.5) => {
    const o = [];
    for (let i = 0; i < n; i++) {
      const a = PI / 2 - (i / n) * 2 * PI,
        C = Math.cos(a),
        s = Math.sin(a);
      o.push([
        w * Math.sign(C) * Math.abs(C) ** (2 / e),
        (b + t) / 2 + ((t - b) / 2) * Math.sign(s) * Math.abs(s) ** (2 / e),
      ]);
    }
    return o;
  };
  const sh = (P, dx) => P.map(([x, h]) => [x + dx, h]);
  // Sheet with thickness.
  const sheet = (g, f, nu, nv, c, m, th) => {
    const V = [],
      F = [],
      W = nv + 1;
    const grid = (d, off, fl) => {
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nv; j++) {
          const p = f(i / nu, j / nv);
          V.push(d ? [p[0] + d[0], p[1] + d[1], p[2] + d[2]] : p);
        }
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const a = off + i * W + j,
            b = a + 1,
            e = a + W,
            h = e + 1;
          F.push(
            ...(fl
              ? [
                  [a, b, e],
                  [b, h, e],
                ]
              : [
                  [a, e, b],
                  [b, e, h],
                ]),
          );
        }
    };
    grid(null, 0, false);
    if (th) {
      const n = V.length;
      grid(th, n, true);
      const E = [];
      for (let i = 0; i < nu; i++)
        E.push([i * W, (i + 1) * W], [(i + 1) * W + nv, i * W + nv]);
      for (let j = 0; j < nv; j++)
        E.push([j + 1, j], [nu * W + j, nu * W + j + 1]);
      E.forEach(([a, b]) => F.push([a, b, a + n], [b, b + n, a + n]));
    }
    mesh(g, V, F, c, m);
  };
  const wing = (g, x0, x1, n, lead, ch, h, ang, th, c, m) => {
    const pr = [
        [0, 0],
        [0.02, 0.26],
        [0.08, 0.48],
        [0.2, 0.62],
        [0.38, 0.6],
        [0.6, 0.42],
        [0.82, 0.18],
        [1, 0.03],
        [1, -0.03],
        [0.8, -0.16],
        [0.55, -0.32],
        [0.3, -0.4],
        [0.12, -0.34],
        [0.03, -0.2],
      ],
      k = pr.length,
      V = [],
      F = [];
    for (let j = 0; j <= n; j++) {
      const x = x0 + ((x1 - x0) * j) / n,
        a = ang(x),
        C = ch(x),
        ca = Math.cos(a),
        sa = Math.sin(a);
      pr.forEach(([u, v]) => {
        const zz = u * C,
          yy = v * th - Math.sin(u * PI) * C * 0.07;
        V.push([x, h(x) + yy * ca + zz * sa, lead(x) + zz * ca - yy * sa]);
      });
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < k; i++) {
        const a = j * k + i,
          b = j * k + ((i + 1) % k);
        F.push([a, a + k, b], [b, a + k, b + k]);
      }
    mesh(g, V, F, c, m);
    [0, n].forEach((j) => {
      const v = V.slice(j * k, j * k + k),
        f = [];
      for (let i = 1; i < k - 1; i++) f.push([0, i, i + 1]);
      mesh(g, v, f, c, m);
    });
  };
  const nrm = (a) => {
      const l = Math.hypot(...a) || 1;
      return a.map((x) => x / l);
    },
    crs = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  const tube = (g, P, r, c, m, o = {}) => {
    if (o.s) {
      const q = [];
      for (let i = 0; i < P.length - 1; i++)
        for (let j = 0; j < o.s; j++) {
          const A = P[Math.max(0, i - 1)],
            B = P[i],
            C = P[i + 1],
            D = P[Math.min(P.length - 1, i + 2)];
          q.push([0, 1, 2].map((t) => cr(A[t], B[t], C[t], D[t], j / o.s)));
        }
      q.push(P[P.length - 1]);
      P = q;
    }
    const R = o.r || 10,
      V = [],
      F = [];
    P.forEach((p, j) => {
      const a0 = P[Math.max(0, j - 1)],
        a1 = P[Math.min(P.length - 1, j + 1)],
        t = nrm([a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]]);
      let up = o.up || (Math.abs(t[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0]);
      const a = nrm(crs(t, up)),
        b = crs(a, t),
        rr = typeof r === "function" ? r(j / (P.length - 1)) : r;
      for (let i = 0; i < R; i++) {
        const q = (i / R) * 2 * PI,
          C = Math.cos(q) * rr * (o.fa || 1),
          s = Math.sin(q) * rr * (o.fb || 1);
        V.push([0, 1, 2].map((k) => p[k] + a[k] * C + b[k] * s));
      }
    });
    for (let j = 0; j < P.length - 1; j++)
      for (let i = 0; i < R; i++) {
        const a = j * R + i,
          b = j * R + ((i + 1) % R);
        F.push([a, b, a + R], [b, b + R, a + R]);
      }
    mesh(g, V, F, c, m);
    [0, P.length - 1].forEach((j) => {
      const v = V.slice(j * R, j * R + R),
        f = [];
      for (let i = 1; i < R - 1; i++) f.push([0, i, i + 1]);
      mesh(g, v, f, c, m);
    });
  };
  // Aerofoil suspension arm, chord along z.
  const arm = (a, b, ch, th, c = K) =>
    tube("solid", [a, b], 1, c, 4, { r: 14, up: [0, 0, 1], fa: th, fb: ch });
  const lathe = (g, cx, cy, z, prof, c, m, s = 1, R = 72, arc = [0, 1]) => {
    const V = [],
      F = [],
      cl2 = arc[1] - arc[0] >= 1,
      n = cl2 ? R : Math.max(4, Math.round(R * (arc[1] - arc[0]))),
      W = cl2 ? n : n + 1;
    prof.forEach(([x, r]) => {
      for (let i = 0; i < W; i++) {
        const a = (arc[0] + ((arc[1] - arc[0]) * i) / n) * 2 * PI;
        V.push([cx + s * x, cy + r * Math.sin(a), z + r * Math.cos(a)]);
      }
    });
    for (let j = 0; j < prof.length - 1; j++)
      for (let i = 0; i < n; i++) {
        const a = j * W + i,
          b = j * W + (cl2 ? (i + 1) % n : i + 1);
        F.push([a, b, a + W], [b, b + W, a + W]);
      }
    mesh(g, V, F, c, m, CREASE, prof.length < 5);
  };
  const box = (g, x0, x1, y0, y1, z0, z1, c, m, f) => {
    const V = [];
    for (const x of [x0, x1])
      for (const y of [y0, y1])
        for (const z of [z0, z1]) V.push(f ? f([x, y, z]) : [x, y, z]);
    mesh(
      g,
      V,
      [
        [0, 1, 3],
        [0, 3, 2],
        [4, 6, 7],
        [4, 7, 5],
        [0, 4, 5],
        [0, 5, 1],
        [2, 3, 7],
        [2, 7, 6],
        [0, 2, 6],
        [0, 6, 4],
        [1, 5, 7],
        [1, 7, 3],
      ],
      c,
      m,
    );
  };
  const ball = (g, c0, r, c, m, f) => {
    const A = 24,
      B = 32,
      V = [],
      F = [];
    for (let j = 0; j <= A; j++)
      for (let i = 0; i < B; i++) {
        const t = (j / A) * PI,
          p = (i / B) * 2 * PI;
        const q = [
          Math.sin(t) * Math.cos(p),
          Math.cos(t),
          Math.sin(t) * Math.sin(p),
        ];
        const w = f ? f(q) : q;
        V.push([c0[0] + r * w[0], c0[1] + r * w[1], c0[2] + r * w[2]]);
      }
    for (let j = 0; j < A; j++)
      for (let i = 0; i < B; i++) {
        const a = j * B + i,
          b = j * B + ((i + 1) % B);
        F.push([a, b, a + B], [b, b + B, a + B]);
      }
    mesh(g, V, F, c, m);
  };

  // Nose and chassis
  const nose = (z, T, w, wS, hS, b, wB, cr0 = 1) => [
    z,
    full([
      [0, T + cr0],
      [w * 0.5, T + cr0 * 0.85],
      [w * 0.86, T + cr0 * 0.2],
      [w, T - 1.6],
      [wS, hS],
      [mix(wS, wB, 0.5) + 0.6, mix(hS, b, 0.55)],
      [wB, b + 2.4],
      [wB * 0.62, b],
      [0, b],
    ]),
  ];
  const nw = S.nw,
    nt = S.nt,
    nb = S.nb;
  loft(
    "body",
    [
      nose(-111.5, 17.5 + nt, nw * 0.4, nw * 0.44, 15.6, 14, nw * 0.3, 0.3),
      nose(-111, 18.8 + nt, nw * 0.62, nw * 0.66, 15.8, 13, nw * 0.5, 0.5),
      nose(-109, 20.6 + nt, nw * 0.8, nw * 0.84, 16.4, 12.2, nw * 0.66, 0.8),
      nose(-105, 22.6 + nt, nw * 0.91, nw * 0.96, 17.4, 12, nw * 0.76, 1),
      nose(-96, 26 + nt, nw * 0.98, nw * 1.04, 19.6 + nt, 13, nw * 0.82, 1.1),
      nose(-64, 36.4 + nt, nw * 1.05, nw * 1.12, 27 + nt, 17.5 + nb, nw * 0.8),
      nose(
        -30,
        47 + nt * 0.7,
        mix(nw, 16, 0.5),
        mix(nw, 16, 0.5) * 1.1,
        36,
        23 + nb,
        10,
        1.2,
      ),
      nose(0, 56 + nt * 0.4, 16.4, 18.4, 44, 27 + nb, 11, 1.4),
      nose(30, 63, 19.5, 22, 48, 26 + nb, 13.5, 1.6),
      nose(60, 67.4, 22.5, 25.5, 50, 19, 17, 1.7),
      nose(84, 69.6, 25, 28.5, 50, 11, 22, 1.6),
      nose(95, 70.2, 26, 29.5, 50, 9, 24, 1.4),
    ],
    "#FFFFFF",
    1,
    { step: 4, k: 4, c0: [K, 4] },
  );
  const cock = (z, T, w, wi, fl, wS, hS) => [
    z,
    full([
      [0, fl],
      [wi * 0.62, fl + 1],
      [wi, T - 3],
      [wi + 1.6, T + 0.5],
      [w, T - 1.2],
      [wS, hS],
      [wS - 1, 24],
      [wS - 5, 9],
      [0, 9],
    ]),
  ];
  loft(
    "body",
    [
      cock(95, 70.2, 26, 13, 68.6, 29.5, 50),
      cock(98, 70.4, 26.2, 16, 58, 29.8, 50),
      cock(104, 70.6, 26.6, 18.6, 42, 30, 50),
      cock(130, 71, 27.6, 20.4, 40, 31, 50),
      cock(152, 71.6, 28, 20.6, 40, 31, 50),
      cock(166, 72.6, 28, 18.5, 50, 31, 50),
      cock(174, 73.6, 27.6, 14, 68, 31, 50),
    ],
    "#FFFFFF",
    1,
    { step: 3, k: 3 },
  );
  loft(
    "body",
    [
      nose(174, 73.6, 26.5, 31, 50, 9, 24, 0.6),
      nose(200, 72, 25, 30, 46, 9, 23),
      nose(250, 58, 21, 25, 38, 9, 19),
      nose(300, 44, 14, 17, 30, 10, 13),
      nose(345, 34, 8, 9.5, 26, 14, 8),
    ],
    "#FFFFFF",
    2,
    { step: 8, k: 3 },
  );
  // Cockpit interior
  loft(
    "solid",
    [
      [99, el(15, 42, 60)],
      [128, el(17, 41, 50)],
      [150, el(18, 41, 46)],
      [168, el(15, 44, 60)],
    ],
    DK,
    10,
    { step: 8, c0: [DK, 10], c1: [DK, 10] },
  );
  loft(
    "body",
    [
      [
        150,
        full([
          [0, 70],
          [9, 70.5],
          [13, 74.5],
          [19, 74.8],
          [20.5, 71],
          [19.5, 62],
          [12, 60],
          [0, 60],
        ]),
      ],
      [
        160,
        full([
          [0, 74],
          [8, 75],
          [13, 77.5],
          [18.5, 76.4],
          [20, 72],
          [19, 62],
          [12, 60],
          [0, 60],
        ]),
      ],
      [
        175,
        full([
          [0, 81],
          [7, 81.5],
          [12, 80],
          [17, 77],
          [19, 73],
          [18, 62],
          [12, 60],
          [0, 60],
        ]),
      ],
    ],
    "#1B1E23",
    10,
    { step: 4, c0: [DK, 10] },
  );
  tube(
    "solid",
    [
      [-9.5, 66, 111],
      [-10.5, 70, 112.5],
      [-7, 73.5, 114],
      [7, 73.5, 114],
      [10.5, 70, 112.5],
      [9.5, 66, 111],
    ],
    1.5,
    "#1D2026",
    10,
    { s: 4 },
  );
  box("solid", -6.5, 6.5, 65, 72.5, 111.5, 113, "#0F1114", 10);
  box("solid", -4, 4, 67.6, 71.6, 113, 113.3, "#38D6C4", 8);
  loft(
    "solid",
    [
      [128, el(15, 48, 66)],
      [140, el(17.5, 48, 71)],
      [152, el(16, 50, 72)],
    ],
    "#23262C",
    10,
    { step: 5, c0: [K, 10] },
  );
  // Helmet
  ball("solid", [0, 79, 143.5], 11.8, "#FFFFFF", 9, ([x, y, z]) => [
    x * 0.96,
    y * 1.06 - (y < -0.3 ? (y + 0.3) * 0.25 : 0),
    z * 1.12 - (z < 0 && y < 0 ? 0.06 : 0),
  ]);
  sheet(
    "solid",
    (u, v) => {
      const a = -1.25 + 2.5 * u,
        t = -0.02 + (0.62 * v - 0.24) * Math.sqrt(1 - (a / 1.32) ** 2),
        r = 12.1;
      return [
        r * 0.97 * Math.sin(a) * Math.cos(t),
        79 + r * 1.06 * Math.sin(t),
        143.5 - r * 1.13 * Math.cos(a) * Math.cos(t),
      ];
    },
    20,
    5,
    "#0B0D12",
    11,
    [0, 0, 0.5],
  );

  // Sidepods: inlet, undercut, downwash
  const pw = S.pw,
    tb = S.tube;
  const pod = (z) => {
    const t = (z - 124) / 226,
      ht =
        mono(
          [124, 140, 165, 200, 240, 280, 320, 356],
          [63.5, 64.5, 63.6, 59.5, 52, 44, 37, 32],
          z,
        ) -
        S.dw * st(165, 260, z) * (1 - st(290, 350, z) * 0.6),
      xo = mono(
        [124, 140, 165, 200, 240, 280, 320, 356],
        [pw - 4, pw - 1, pw, pw - 1.5, pw - 9, pw - 22, pw - 38, 15],
        z,
      ),
      hl = mono(
        [124, 140, 165, 200, 240, 280, 320, 356],
        [48 + tb * 5, 46.5 + tb * 5, 43 + tb * 4, 36, 28.5, 22, 18, 16],
        z,
      );
    let xu = mono(
      [124, 140, 165, 200, 240, 280, 320, 356],
      [29, 30.5, 32, 33, 32, 27, 18, 9],
      z,
    );
    xu = mix(
      xo - 2,
      xu,
      cl(S.uc, 0.9, 1.2) * (1 - st(S.ue, S.ue + 55, z) * 0.86),
    );
    xu = Math.min(xu, xo - 1.2);
    const cap = Math.min(ht, 200),
      th = ht - hl,
      hb = 7.5,
      fil = S.fi * 11 * st(150, 215, z) * (1 - st(285, 345, z));
    return [
      [20, cap - 1 + fil * 1.25],
      [mix(24, xo, 0.45), cap + 0.6 + fil * 0.5],
      [xo - 7, cap - 0.6],
      [xo - 1.8, cap - th * 0.2],
      [xo, cap - th * 0.5],
      [xo - 1.6, hl + th * 0.13],
      [xo - 7, hl - 0.8],
      [mix(xu, xo, 0.32), hl - 3.5],
      [xu, mix(hl, hb, 0.5)],
      [xu + 1.5, hb + 4],
      [xu + 5, hb],
      [16, hb],
    ].map(([x, h]) => [Math.max(x, 7), Math.max(h, 7)]);
  };
  const zf = (x, h, z) =>
    (1 - st(126, 175, z)) *
    ((64 - h) * 0.22 + Math.max(0, x - 40) * 0.1) *
    (h > 30 ? 1 : 0.4);
  const inl = (k, d) => {
    const P = pod(124),
      cx = 44,
      cy = (P[1][1] + P[6][1]) / 2;
    return P.map(([x, h], i) =>
      i >= 1 && i <= 6
        ? [cx + (x - cx) * k, cy + (h - cy) * (1 - (1 - k) * 1.9)]
        : i === 0
          ? [30, cy + (P[0][1] - cy) * (1 - (1 - k) * 1.9)]
          : i === 7
            ? [30, cy + (P[6][1] - cy) * (1 - (1 - k) * 1.9)]
            : [24, h],
    );
  };
  const zs = [];
  for (let z = 128; z <= 356; z += 6) zs.push([z, pod(z)]);
  for (const s of [-1, 1]) {
    loft(
      "body",
      [[123.2, inl(0.965)], [123.6, inl(0.985)], [125, pod(124.6)], ...zs],
      "#FFFFFF",
      1,
      { raw: 1, k: 4, s, zf },
    );
    loft(
      "body",
      [
        [123.2, inl(0.965)],
        [124.4, inl(0.945)],
        [130, inl(0.93)],
        [152, inl(0.8)],
      ],
      L.podIn || K,
      10,
      { raw: 1, k: 4, s, zf, c1: [DK, 10] },
    );
    // Mirror
    const y = 73.5;
    loft(
      "body",
      [
        [107, sh(el(9.5, y - 1.6, y + 1.8, 12, 4), 56)],
        [108.4, sh(el(10.8, y - 2.6, y + 2.8, 12, 4), 56)],
        [112, sh(el(11.2, y - 3, y + 3, 12, 5), 56)],
        [115, sh(el(11.2, y - 3, y + 3, 12, 5), 56)],
      ],
      L.mir || K,
      7,
      { step: 2, s, c0: [L.mir || K, 7] },
    );
    loft(
      "solid",
      [
        [115, sh(el(10.2, y - 2.3, y + 2.3, 12, 5), 56)],
        [115.3, sh(el(10.2, y - 2.3, y + 2.3, 12, 5), 56)],
      ],
      "#9FB3C8",
      6,
      { step: 1, s, c1: [`#A9BCD0`, 6] },
    );
    arm([s * 26, 69.5, 108], [s * 47, 73.5, 112], 2.2, 0.5);
    arm([s * 52, 63.5, 128], [s * 55, 71, 114], 1.8, 0.5);
    // Front floor boards
    const bv = S.bv,
      hv = [37, 33, 25][bv],
      bl = [40, 74, 42][bv];
    sheet(
      "solid",
      (u, v) => {
        const top = [
          mix(hv, 12, st(0.3, 1, u)),
          mix(hv, 11, st(0.05, 1, u) ** 0.8),
          mix(hv, 20, u),
        ][bv];
        return [
          s * ([74, 80, 75][bv] - (bv === 1 ? 7 : 1.5) * u - 3 * (1 - v) * (1 - u)),
          mix(5.5, top, v),
          80 + u * bl + v * 5 * (1 - u),
        ];
      },
      14,
      8,
      K,
      12,
      [s * 0.8, 0, 0],
    );
    for (let i = 0; i < 4; i++) {
      const h0 = 8.5 + i * 5.2;
      sheet(
        "solid",
        (u, v) =>
          bv === 2
            ? [
                s * (56 + 22.5 * v),
                h0 + 2.5 * Math.sin(u * PI * 0.5) * (1 - v * 0.4) - 1.6 * v,
                82 + u * (42 - i * 3) + v * 3,
              ]
            : [s * (68 + 4 * v), 7 + i * 1.5, 92 + u * 20],
        8,
        4,
        "#2A2E35",
        4,
        [0, 0.7, 0],
      );
    }
    arm([s * 29, 20, 86], [s * 70, 14, 90], 1.6, 0.5);
    // Floor edge
    sheet(
      "solid",
      (u, v) => {
        const z = 118 + u * 196;
        return [
          s * (71 + 4.5 * v + 1.2 * Math.sin(u * PI)),
          6.4 + 3.6 * v * v + (Math.sin(u * 40) > 0.4 ? 0.35 : 0),
          z,
        ];
      },
      48,
      4,
      "#282B32",
      4,
      [0, -0.6, 0],
    );
    arm([s * 60, 8, 286], [s * 30, 27, 292], 0.35, 0.35, "#5D6673");
  }
  // Floor and diffuser
  const fx = (z) =>
    mono(
      [82, 88, 118, 200, 300, 318, 330, 346],
      [48, 66, 71.5, 72.5, 72, 60, 48, 47],
      z,
    );
  sheet(
    "solid",
    (u, v) => {
      const z = 82 + u * 264;
      return [(v * 2 - 1) * fx(z), 6.4, z];
    },
    60,
    16,
    "#25282E",
    4,
    [0, -2, 0],
  );
  sheet(
    "solid",
    (u, v) => {
      const x = (v * 2 - 1) * 47;
      return [
        x,
        6 + 24 * Math.pow(u, 1.35) * (1 - 0.12 * Math.abs(v * 2 - 1)),
        324 + u * 70,
      ];
    },
    14,
    18,
    "#25282E",
    4,
    [0, -0.8, 0],
  );
  for (const s of [-1, 1]) {
    sheet(
      "solid",
      (u, v) => [
        s * (47 + 1.5 * u),
        mix(5, 8 + 24 * Math.pow(u, 1.2), v),
        322 + u * 73,
      ],
      12,
      4,
      K,
      4,
      [s * 0.7, 0, 0],
    );
    for (const x of [13, 25, 36])
      sheet(
        "solid",
        (u, v) => [
          s * (x + u * 3),
          mix(5.5, 6 + 23 * Math.pow(0.25 + 0.75 * u, 1.35), v),
          341 + u * 53,
        ],
        8,
        3,
        "#2C3037",
        4,
        [s * 0.5, 0, 0],
      );
    sheet(
      "solid",
      (u, v) => [s * (49 + 6 * v), 24 + 7 * u + 1.5 * v, 372 + u * 20],
      5,
      3,
      K,
      4,
      [0, 0.5, 0],
    );
  }

  // Engine cover and airbox
  const [aw, ah, tri] = S.ab,
    aT = 104,
    aB = aT - ah;
  const air = (k, z) => {
    const n = 16,
      o = [];
    for (let i = 0; i < n; i++) {
      const a = PI / 2 - (i / n) * 2 * PI,
        C = Math.cos(a),
        s = Math.sin(a),
        q = 2 / 2.4;
      const hh = Math.sign(s) * Math.abs(s) ** q,
        w = aw * (1 - tri * 0.42 * (hh * 0.5 + 0.5));
      o.push([
        k * w * Math.sign(C) * Math.abs(C) ** q,
        (aT + aB) / 2 + ((k * ah) / 2) * hh,
      ]);
    }
    return [z, o];
  };
  const af = (x, h, z) => (1 - st(186, 206, z)) * (aT - h) * 0.16;
  loft(
    "body",
    [
      air(0.95, 183.4),
      air(0.985, 183.8),
      air(1, 185.2),
      air(1, 191),
      air(0.96, 199),
      air(0.6, 216),
    ],
    L.air || "#FFFFFF",
    L.air ? 7 : 2,
    { step: 5, k: 3, zf: af },
  );
  loft(
    "body",
    [air(0.95, 183.4), air(0.92, 185), air(0.86, 196), air(0.7, 210)],
    L.airIn || K,
    L.airIn ? 7 : 10,
    { step: 4, k: 3, zf: af, c1: [DK, 10] },
  );
  box("body", -1, 1, aB + 1, aT - 1, 188, 200, K, 4);
  const cov = (z, T, a, b, c, d, hb) => {
    const H = T - hb;
    return [
      z,
      full([
        [0, T],
        [a, T - H * 0.05],
        [b, T - H * 0.2],
        [mix(b, c, 0.55), T - H * 0.42],
        [c, T - H * 0.64],
        [d * 0.82, T - H * 0.86],
        [d, hb],
        [d * 0.8, hb - 8],
        [0, hb - 8],
      ]),
    ];
  };
  loft(
    "body",
    [
      cov(191, 101.4, aw * 0.5, aw * 0.86, aw * 0.98, 19, 66),
      cov(197, aT + 0.1, aw * 0.6, aw * 1.02, aw * 1.16, 23, 64),
      cov(
        212,
        aT + 0.2,
        aw * 0.58,
        aw * 1.04,
        Math.max(16.5, aw * 1.25),
        28.5,
        60.5,
      ),
      cov(226, 103.2, aw * 0.54, Math.max(11.8, aw * 0.95), 18.2, 31, 57),
      cov(243, 101, 5.6, 11.8, 19 + S.fi * 4, 32 + S.fi * 3, 52),
      cov(270, 95, 4.8, 10.8, 18.5 + S.fi * 4, 31 + S.fi * 2, 45),
      cov(297, 85, 4.2, 9.6, 17.5 * S.rw, 29 * S.rw, 39),
      cov(322, 73.5, 4, 9, 16 * S.rw, 26.5 * S.rw, 34),
      cov(342, 64, 4.2, 8.6, 13.5 * S.rw, 21 * S.rw, 32),
      cov(354, 58.5, 4.4, 8, 11, 14, 32),
      cov(362, 55, 4.4, 7.2, 8.6, 9.5, 33),
    ],
    "#FFFFFF",
    2,
    { step: 5, k: 3, c1: [DK, 10] },
  );
  sheet(
    "body",
    (u, v) => {
      const z = 240 + u * 93,
        top = mono([240, 262, 300, 326, 333], [101.6, 100, 95.4, 91.4, 89], z),
        bot = Math.max(
          mono([240, 270, 297, 322, 334], [94, 88, 77, 66, 68], z),
          0,
        );
      return [-0.55 * (1 - v * 0.6), mix(bot, top, v), z + (v < 0.3 ? 0 : 0)];
    },
    26,
    6,
    "#FFFFFF",
    2,
    [1.1, 0, 0],
  );
  // T-camera, antennas
  tube(
    "solid",
    [
      [0, 101, 197],
      [0, 109, 198],
    ],
    1.5,
    K,
    7,
    { fb: 2 },
  );
  loft(
    "solid",
    [
      [193, el(8, 108.6, 110, 12, 2)],
      [195, el(11.5, 108, 111, 12, 2)],
      [200, el(11.5, 108.2, 110.8, 12, 2)],
      [203, el(9, 109, 110, 12, 2)],
    ],
    "#FFFFFF",
    9,
    { step: 2, c0: [K, 7], c1: [K, 7] },
  );
  for (const s of [-1, 1]) {
    loft(
      "solid",
      [
        [196, sh(el(3, 91.5, 95, 10, 2.4), 15)],
        [205, sh(el(3, 91.5, 95, 10, 2.4), 15)],
      ],
      K,
      7,
      { step: 5, s, c0: ["#05070A", 11], c1: [K, 7] },
    );
    arm([s * 9, 92, 201], [s * 14, 93, 201], 1.4, 0.6);
  }
  tube(
    "solid",
    [
      [0, 66, 57],
      [0, 78, 58.5],
    ],
    0.3,
    "#9BA6B5",
    6,
    { r: 6 },
  );
  tube(
    "solid",
    [
      [0, 78, 59.5],
      [0, 78.4, 53],
    ],
    0.5,
    "#9BA6B5",
    6,
    { r: 6 },
  );

  // Halo
  const hc = L.halo || K;
  tube(
    "solid",
    [
      [0, 69, 85],
      [0, 77, 92],
      [0, 85, 101],
      [0, 89.6, 108],
    ],
    (t) => 1.7 + 1 * t * t,
    hc,
    7,
    { s: 5, r: 14, fb: 1.35, up: [0, 0, 1] },
  );
  tube(
    "solid",
    [
      [-23.5, 71, 171],
      [-23.4, 76.5, 165],
      [-22.4, 82.5, 154],
      [-20.2, 88, 138],
      [-15.4, 90.6, 121],
      [-8, 91.4, 110],
      [0, 91.4, 106.5],
      [8, 91.4, 110],
      [15.4, 90.6, 121],
      [20.2, 88, 138],
      [22.4, 82.5, 154],
      [23.4, 76.5, 165],
      [23.5, 71, 171],
    ],
    2.6,
    hc,
    7,
    { s: 8, r: 16, fa: 1.2, fb: 0.95 },
  );

  // Front wing
  const q = (x) => Math.abs(x) / 62,
    le = (x) => -113.5 + 25 * cl((q(x) - 0.14) / 0.86, 0, 1) ** 1.12,
    fh = (x) => 7.6 + 1.6 * (1 - st(0.1, 0.4, q(x))) + 4.6 * q(x) ** 2.4;
  wing(
    "solid",
    -62,
    62,
    44,
    le,
    () => 21,
    fh,
    (x) => 0.1 + 0.04 * q(x),
    3,
    "#FFFFFF",
    3,
  );
  // Carbon cradle joining the nose tip to the main plane
  loft(
    "solid",
    [
      [-113, el(nw * 0.6, 8.4, 11, 12, 3)],
      [-111, el(nw * 0.9, 7.8, 15, 12, 3.4)],
      [-104, el(nw * 0.96, 7.6, 17.4, 12, 3.6)],
      [-92, el(nw * 0.9, 8.4, 18.4 + nt, 12, 3.6)],
      [-84, el(nw * 0.6, 12, 19 + nt, 12, 3)],
    ],
    L.tip || K,
    4,
    { step: 4, c0: [K, 4], c1: [K, 4] },
  );
  for (const s of [-1, 1]) {
    const a = s < 0 ? -63 : nw + 0.4,
      b = s < 0 ? -nw - 0.4 : 63;
    wing(
      "fwing",
      a,
      b,
      24,
      (x) => le(x) + 18.6,
      () => 19,
      (x) => fh(x) + 3.4,
      (x) => 0.3 - 0.04 * q(x),
      2.5,
      "#FFFFFF",
      3,
    );
    wing(
      "fwing",
      a,
      b,
      24,
      (x) => le(x) + 34.6,
      (x) => 19 - 3 * q(x),
      (x) => fh(x) + 9.6,
      (x) => 0.5 - 0.06 * q(x),
      2.1,
      "#FFFFFF",
      3,
    );
    // Endplate, footplate, dive plane
    const px = (u, v) => 62.5 + 3.4 * u * u + 3.5 * v * v * u;
    sheet(
      "solid",
      (u, v) => {
        const top = mix(15, 39, st(-0.12, 0.72, u)) - 2 * st(0.8, 1, u);
        return [
          s * px(u, v),
          mix(6, top, v),
          -93 + 53 * u + v * (5 - 8 * u),
        ];
      },
      18,
      10,
      L.ep,
      12,
      [s * 0.7, 0, 0],
    );
    sheet(
      "solid",
      (u, v) => [
        s * (px(u, 0) + v * (30 - 3.4 * u * u)),
        5.2 +
          7.5 * Math.sin(PI * Math.min(1, v * 1.12)) * (0.15 + 0.85 * u) +
          4.5 * st(0.93, 1, v) * (0.3 + 0.7 * u) -
          1.2 * v * (1 - u),
        mix(-90 + v * 17, -40 - v * 3, u),
      ],
      14,
      22,
      K,
      4,
      [0, -0.9, 0],
    );
    sheet(
      "solid",
      (u, v) => [
        s * (64.5 + 13 * v),
        25 + 5 * u - v * 2.5,
        -68 + v * 5 + u * (18 - v * 6),
      ],
      5,
      6,
      K,
      4,
      [0, 0.6, 0],
    );
    sheet(
      "solid",
      (u, v) => [
        s * (nw * 0.72),
        mix(9.5, 17.5 + nt + 4 * u, v),
        -100 + u * 26 + v * 2,
      ],
      4,
      3,
      K,
      4,
      [s * 1.1, 0, 0],
    );
    for (const x of [30, 50])
      sheet(
        "solid",
        (u, v) => [s * x, fh(x) + 1.5 + v * 4.5 + u * 6, le(x) + 13 + u * 15],
        3,
        3,
        K,
        4,
        [s * 0.5, 0, 0],
      );
  }

  // Rear wing
  const rh = (x) => 78 - 2.4 * Math.cos((cl(Math.abs(x) / 56, 0, 1) * PI) / 2);
  wing(
    "solid",
    -55.5,
    55.5,
    30,
    (x) => 354 + 3 * Math.cos(((x / 56) * PI) / 2) * -1,
    () => 27,
    rh,
    () => 0.12,
    3.8,
    "#FFFFFF",
    3,
  );
  wing(
    "rwing",
    -55,
    55,
    24,
    () => 379,
    () => 19,
    (x) => rh(x) + 5.2,
    () => 0.46,
    2.8,
    "#FFFFFF",
    3,
  );
  wing(
    "rwing",
    -55,
    55,
    24,
    () => 396,
    () => 14,
    (x) => rh(x) + 13.6,
    () => 0.72,
    2.3,
    "#FFFFFF",
    3,
  );
  for (const s of [-1, 1]) {
    sheet(
      "solid",
      (u, v) => {
        const h = mix(43, 95.5, v),
          x = 56 - 18 * (1 - st(43, 72, h)) ** 1.25,
          z0 = mix(378, 350, st(43, 79, h)),
          z1 = mix(398, 413, st(43, 75, h));
        return [
          s * x,
          h - (v > 0.97 ? 0 : 0) + (u - 0.5) * 3 * v,
          mix(z0, z1, u),
        ];
      },
      14,
      26,
      "#FFFFFF",
      2,
      [s * 0.9, 0, 0],
    );
    arm([s * 38, 44, 386], [s * 26, 30, 386], 5, 0.5);
    tube(
      "solid",
      [
        [s * 5.5, 44, 374],
        [s * 6.5, 62, 368],
        [s * 7.5, 76.5, 366],
      ],
      1,
      K,
      4,
      { s: 5, r: 14, up: [0, 0, 1], fa: 0.75, fb: 5.5 },
    );
  }
  loft(
    "solid",
    [
      [362, el(1.5, 91, 93.5)],
      [366, el(3, 89.5, 95)],
      [376, el(3.2, 90, 95.4)],
      [386, el(1.6, 92, 94.4)],
    ],
    K,
    7,
    { step: 3, c0: [K, 7], c1: [K, 7] },
  );
  tube(
    "solid",
    [
      [0, 79, 370],
      [0, 91, 370],
    ],
    0.8,
    K,
    4,
    { fb: 3 },
  );
  loft(
    "solid",
    [
      [340, el(9, 22, 46, 12, 4)],
      [365, el(6.5, 26, 47, 12, 4)],
      [408, el(5.4, 31, 46.5, 12, 5)],
      [411, el(5, 31.6, 46, 12, 5)],
    ],
    K,
    4,
    { step: 8, c1: [DK, 10] },
  );
  for (let i = 0; i < 3; i++)
    box(
      "solid",
      -3.4,
      3.4,
      33.6 + i * 4,
      36.2 + i * 4,
      411,
      411.7,
      "#FF2418",
      8,
    );
  for (const s of [-1, 1])
    box("solid", s * 56.2, s * 57.2, 79, 93.5, 412.5, 413.6, "#FF2418", 8);
  lathe2([0, 54, 0], 352, 379, 5.8);
  function lathe2(c, z0, z1, r) {
    const R = 32,
      V = [],
      F = [],
      pf = [
        [z0, r * 0.9],
        [z1, r],
        [z1 + 0.3, r * 0.94],
        [z1 - 0.4, r * 0.88],
        [z0 + 6, r * 0.8],
        [z0 + 6, 0.01],
      ];
    pf.forEach(([z, q]) => {
      for (let i = 0; i < R; i++) {
        const a = (i / R) * 2 * PI;
        V.push([c[0] + q * Math.cos(a), c[1] + q * Math.sin(a), z]);
      }
    });
    for (let j = 0; j < pf.length - 1; j++)
      for (let i = 0; i < R; i++) {
        const a = j * R + i,
          b = j * R + ((i + 1) % R);
        F.push([a, b, a + R], [b, b + R, a + R]);
      }
    mesh("solid", V, F, "#8A7A68", 6);
  }

  // Wheels
  const wheel = (s, z, w, cx) => {
    const h = w / 2,
      r = 35.6,
      rim = 23.4,
      rg = L.ring ? L.rg || 4.6 : 2.6,
      prof = [[-h * 0.8, rim]];
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      prof.push([
        -h * (0.86 + 0.14 * Math.sin((t * PI) / 2)),
        rim + (r * 0.9 - rim) * t,
      ]);
    }
    const n = 6;
    for (let i = 1; i <= n; i++) {
      const a = ((i / n) * PI) / 2;
      prof.push([
        -h * (0.84 + 0.16 * Math.cos(a)),
        r * 0.9 + r * 0.1 * Math.sin(a),
      ]);
    }
    prof.push([-h * 0.4, r * 1.004], [0, r * 1.006], [h * 0.4, r * 1.004]);
    for (let i = n; i >= 1; i--) {
      const a = ((i / n) * PI) / 2;
      prof.push([
        h * (0.84 + 0.16 * Math.cos(a)),
        r * 0.9 + r * 0.1 * Math.sin(a),
      ]);
    }
    for (let i = 5; i >= 0; i--) {
      const t = i / 5;
      prof.push([
        h * (0.86 + 0.14 * Math.sin((t * PI) / 2)),
        rim + (r * 0.9 - rim) * t,
      ]);
    }
    prof.push([h * 0.8, rim]);
    lathe("solid", s * cx, r, z, prof, "#17181B", 5, s, 84);
    const side = (R0) => {
      const t = cl((R0 - rim) / (r * 0.9 - rim), 0, 1);
      return h * (0.86 + 0.14 * Math.sin((t * PI) / 2)) + 0.12;
    };
    // Sidewall print: two chequered bands, two rows of blocks, no lettering.
    const mark = (r0, r1, a0, a1) =>
      lathe(
        "solid",
        s * cx,
        r,
        z,
        [
          [side(r0), r0],
          [side(r1), r1],
        ],
        "#E9EBEE",
        7,
        s,
        84,
        [a0, a1],
      );
    for (const o of [0, 0.5]) {
      for (let k = 0; k < 3; k++)
        for (let i = 0; i < 13; i++) {
          const w0 = 0.0065 * (1 - i * 0.035),
            a0 = o + 0.03 + i * 0.0165 + (k % 2) * 0.0082;
          mark(26.6 + k * 1.35, 27.95 + k * 1.35, a0, a0 + w0);
        }
      [1.5, 0.6, 1.6, 1.4, 1.2, 1.2, 0.6].reduce((a0, w0) => {
        mark(27, 30.4, a0, a0 + w0 * 0.0085);
        return a0 + w0 * 0.0085 + 0.0045;
      }, o + 0.31);
    }
    lathe(
      "solid",
      s * cx,
      r,
      z,
      [
        [h * 0.8, rim],
        [h * 0.93, rim],
        [h * 0.95, rim - 0.7],
        [h * 0.9, rim - 1.3],
      ],
      "#2A2E35",
      6,
      s,
    );
    lathe(
      "solid",
      s * cx,
      r,
      z,
      [
        [h * 0.9, rim - 1.3],
        [h * 0.84, rim - 2.2],
        [h * 0.8, rim - rg],
      ],
      "#23272D",
      6,
      s,
      72,
      [0, 1],
    );
    const rc = [].concat(L.ring || "#23272D");
    for (let i = 0; i < 16; i++)
      lathe(
        "solid",
        s * cx,
        r,
        z,
        [
          [h * 0.905, rim - 1.3],
          [h * 0.85, rim - 2.2],
          [h * 0.81, rim - rg],
        ],
        rc[Math.floor((i * rc.length) / 16)],
        L.ring ? 7 : 6,
        s,
        72,
        [i / 16, (i + 1) / 16],
      );
    lathe(
      "solid",
      s * cx,
      r,
      z,
      [
        [h * 0.8, rim - rg],
        [h * 0.2, rim - 3.6],
        [-h * 0.7, rim - 3],
      ],
      "#191C21",
      6,
      s,
    );
    lathe(
      "solid",
      s * cx,
      r,
      z,
      [
        [-h * 0.8, rim],
        [-h * 0.8, rim - 3],
        [-h * 0.3, 17],
        [-h * 0.3, 0.01],
      ],
      DK,
      10,
      s,
      48,
    );
    lathe(
      "solid",
      s * cx,
      r,
      z,
      [
        [-h * 0.28, 16.6],
        [h * 0.2, 16.2],
        [h * 0.26, 14],
        [h * 0.26, 5],
      ],
      "#20242A",
      10,
      s,
      48,
    );
    // Full wheel cover, hidden behind the spokes of the teams without one
    const dx = L.disc ? 0.94 : 0.1;
    lathe(
      "solid",
      s * cx,
      r,
      z,
      [
        [h * (dx - 0.06), rim - rg],
        [h * dx, rim - rg - 1.5],
        [h * (dx + 0.03), 12],
        [h * dx, 5.5],
        [h * (dx - 0.1), 5],
      ],
      L.disc || "#15181C",
      L.disc ? 7 : 10,
      s,
      60,
    );
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 2 * PI + (z ? 0.2 : 0),
        P = (R0, da, x) => [
          s * (cx + x),
          r + R0 * Math.sin(a + da),
          z + R0 * Math.cos(a + da),
        ];
      tube(
        "solid",
        [P(4.6, 0, h * 0.5), P(11, 0.02, h * 0.68), P(16, 0.05, h * 0.76)],
        (t) => 1.25 - 0.25 * t,
        "#30353D",
        6,
        { r: 8 },
      );
      for (const d of [-1, 1])
        tube(
          "solid",
          [P(14.6, 0.05, h * 0.75), P(rim - 3, 0.05 + d * 0.16, h * 0.82)],
          0.85,
          "#30353D",
          6,
          { r: 7 },
        );
    }
    lathe(
      "solid",
      s * cx,
      r,
      z,
      [
        [h * 0.42, 5.6],
        [h * 0.62, 5.4],
        [h * 0.66, 4],
      ],
      "#3A4049",
      6,
      s,
      32,
    );
    lathe(
      "solid",
      s * cx,
      r,
      z,
      [
        [h * 0.6, 3.6],
        [h * 0.92, 3.2],
        [h * 0.92, 1.6],
        [h * 0.7, 1.4],
        [h * 0.7, 0.01],
      ],
      L.nut || "#D9DDE3",
      6,
      s,
      6,
    );
  };
  for (const s of [-1, 1]) {
    wheel(s, 0, 28.5, 80.6);
    wheel(s, 340, 38, 75.8);
    // Brake ducts
    lathe(
      "solid",
      s * 59,
      35.6,
      0,
      [
        [0, 6],
        [0.4, 21],
        [3, 22.4],
        [7, 22.6],
      ],
      K,
      4,
      s,
      48,
    );
    lathe(
      "solid",
      s * 51,
      35.6,
      340,
      [
        [0, 6],
        [0.4, 20],
        [3, 21.6],
        [6, 22],
      ],
      K,
      4,
      s,
      48,
    );
    loft(
      "solid",
      [
        [-20, sh(el(4, 30, 46, 10, 4), 60)],
        [-8, sh(el(3.2, 28, 48, 10, 4), 61)],
        [4, sh(el(2, 28, 46, 10, 4), 62)],
      ],
      K,
      4,
      { step: 5, s, c0: [DK, 10] },
    );
    for (let i = 0; i < 3; i++) {
      sheet(
        "solid",
        (u, v) => [s * (45 + 7 * v), 18 + i * 11 + 3 * u, 326 + u * 26],
        5,
        3,
        K,
        4,
        [0, 0.5, 0],
      );
      sheet(
        "solid",
        (u, v) => [s * (54 + 6 * v), 16 + i * 6 + 2 * u, 12 + u * 14],
        4,
        3,
        K,
        4,
        [0, 0.5, 0],
      );
    }
    // Front and rear suspension
    const u0 = [s * 64, 50, 2],
      l0 = [s * 65, 19, 2];
    arm([s * 16, 54.5, -16], u0, 3.4, 0.75);
    arm([s * 21, 58.5, 40], u0, 3.4, 0.75);
    arm([s * 13, 28, -18], l0, 3, 0.7);
    arm([s * 16, 25, 40], l0, 3, 0.7);
    arm([s * 19.5, 57, 22], [s * 62, 24, 6], 2.6, 0.9);
    arm([s * 15.5, 46, -20], [s * 64, 44, -11], 2.4, 0.7);
    const u1 = [s * 56, 51, 338],
      l1 = [s * 57, 19, 338];
    arm([s * 11, 49, 296], u1, 3.2, 0.8);
    arm([s * 6, 56, 378], u1, 3.2, 0.8);
    arm([s * 15, 20, 292], l1, 3.2, 0.8);
    arm([s * 6, 22, 372], l1, 3.2, 0.8);
    arm([s * 9, 46, 318], [s * 55, 22, 334], 2.2, 0.9);
    arm([s * 8, 24, 366], [s * 57, 28, 352], 2, 0.6);
    tube(
      "solid",
      [
        [s * 8, 36, 340],
        [s * 58, 35.6, 340],
      ],
      2,
      "#4A515C",
      6,
      { r: 14 },
    );
  }

  // Power unit (schematic)
  const E = (v) => [v[0], v[1], (v[2] - 262) * 0.92 + 214],
    bx = (g, a, b, c, d, e, f, k, m, fn) =>
      box(g, a, b, c, d, e, f, k, m, (v) => E(fn ? fn(v) : v)),
    tb2 = (g, P, r, k, m, o) => tube(g, P.map(E), r, k, m, o);
  bx("ice", -13, 13, 9, 27, 262, 334, "#7A828E", 6);
  bx("ice", -15, 15, 7, 11, 260, 336, "#3E444D", 6);
  for (const s of [-1, 1]) {
    const rot = (v) => {
      const a = s * -0.785,
        x = v[0],
        y = v[1] - 22;
      return [
        x * Math.cos(a) - y * Math.sin(a),
        22 + x * Math.sin(a) + y * Math.cos(a),
        v[2],
      ];
    };
    bx("ice", -7, 7, 24, 42, 264, 332, "#9AA3B0", 6, rot);
    bx("ice", -7.6, 7.6, 42, 47, 266, 330, "#D8261C", 7, rot);
    bx("ice", -4, 4, 47, 48.4, 268, 328, "#B01A12", 7, rot);
    for (let i = 0; i < 3; i++) {
      bx(
        "ice",
        -2.6,
        2.6,
        48,
        51,
        273 + i * 20,
        283 + i * 20,
        "#17191D",
        7,
        rot,
      );
      for (const e of [-6.4, 6.4])
        tb2(
          "ice",
          [
            [e, 46, 270 + i * 20],
            [e, 48.4, 270 + i * 20],
          ].map(rot),
          0.9,
          "#C9D0D9",
          6,
          { r: 6 },
        );
      tb2(
        "turbo",
        [
          [s * 23, 31, 278 + i * 20],
          [s * 31, 27, 282 + i * 20],
          [s * 30, 24, 306 + i * 13],
          [s * 20, 32, 338 + i * 2],
          [s * 7, 40, 347],
        ],
        2.6,
        "#B98A5A",
        6,
        { s: 7, r: 14 },
      );
    }
  }
  loft(
    "ice",
    [
      [218, el(9, 47, 56, 12, 3)],
      [246, el(10.5, 47, 59, 12, 3)],
      [276, el(8, 47, 56, 12, 3)],
    ],
    "#1E2228",
    4,
    { step: 6, c0: [K, 7], c1: [K, 7] },
  );
  for (let i = 0; i < 3; i++)
    for (const s of [-1, 1])
      tb2(
        "ice",
        [
          [s * 7, 50, 278 + i * 20],
          [s * 13, 47, 278 + i * 20],
          [s * 17, 41, 278 + i * 20],
        ],
        2.5,
        "#3A414C",
        4,
        { s: 4, r: 12 },
      );
  const ringT = (z, R, r, c) => {
    const P = [];
    for (let i = 0; i <= 44; i++) {
      const a = (i / 44) * PI * 1.9;
      P.push([R * Math.cos(a), 42 + R * Math.sin(a), z]);
    }
    tb2("turbo", P, (t) => r * (0.55 + 0.6 * t), c, 6, { r: 16 });
  };
  ringT(343, 8.5, 4.7, "#D3D9E1");
  ringT(356, 8.5, 4.9, "#B07B47");
  tb2(
    "turbo",
    [
      [0, 42, 336],
      [0, 42, 364],
    ],
    5,
    "#7B838F",
    6,
    { r: 24 },
  );
  tb2(
    "turbo",
    [
      [0, 42, 364],
      [0, 46, 384],
      [0, 53, 404],
    ],
    4.8,
    "#A98256",
    6,
    { r: 24, s: 5 },
  );
  tb2(
    "mguk",
    [
      [-23, 15, 262],
      [-23, 15, 298],
    ],
    7.4,
    "#00C9B6",
    7,
    { r: 36 },
  );
  tb2(
    "mguk",
    [
      [-23, 15, 257],
      [-23, 15, 262],
    ],
    5,
    "#5E6875",
    6,
    { r: 24 },
  );
  for (let i = 0; i < 6; i++)
    tb2(
      "mguk",
      [
        [-23, 15, 266 + i * 5.4],
        [-23, 15, 268.4 + i * 5.4],
      ],
      8.4,
      "#0A8F83",
      6,
      { r: 36 },
    );
  for (const e of [-2, 0, 2])
    tb2(
      "mguk",
      [
        [-21 + e, 20, 262],
        [-19 + e, 25, 250],
        [-14 + e, 22, 236],
      ],
      0.9,
      "#FF8A1F",
      7,
      { s: 5, r: 8 },
    );
  box("batt", -20, 20, 9, 24, 166, 206, "#23272E", 7);
  box("batt", -20.6, 20.6, 14.5, 16.5, 165.4, 206.6, "#FFC42E", 7);
  for (let i = 0; i < 5; i++)
    for (const s of [-1, 1])
      box(
        "batt",
        s * 1.4,
        s * 18.6,
        24,
        28.6,
        168.5 + i * 7.6,
        174.6 + i * 7.6,
        "#FFC42E",
        7,
      );
  loft(
    "box",
    [
      [284, el(14.5, 9, 31, 12, 3.6)],
      [306, el(11, 10, 33, 12, 3.4)],
      [345, el(8, 14, 36, 12, 3)],
      [366, el(6, 22, 40, 12, 3)],
    ],
    "#59616D",
    6,
    { step: 6 },
  );
  for (const s of [-1, 1])
    box("box", s * 27, s * 50, 14, 44, 166, 171, "#2C323B", 6, (v) => [
      v[0],
      v[1],
      v[2] + (v[1] - 14) * 0.8,
    ]);
  G._n = base;
  return G;
}
