/**
 * Air flowing over an external model. Not a fluid simulation: the lines follow
 * the real outline of the car, and hand-set curves bend them at the flaps.
 * Units and axes are those of flap-zones.ts; the air comes from -z.
 */
import * as THREE from "three";

/** Extent of the lines along z, and how many points draw each one. */
const FROM = -470, TO = 620, POINTS = 200;
/** Grid of the outline seen from above. */
const CELL = 4, COLS = 60, ROWS = 140, X0 = -120, Z0 = -280;
const FADE_SECONDS = 0.3;
const smooth = THREE.MathUtils.smoothstep;

/** Top outline of the car, without its rear wing: air also runs under that. */
function outline(root, wing) {
  const raw = new Float32Array(COLS * ROWS);
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const put = (x, y, z) => {
    if (z > wing.z[0] - 25 && y > 58) return;
    const c = Math.round((x - X0) / CELL), r = Math.round((z - Z0) / CELL);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
    const i = r * COLS + c;
    if (y > raw[i]) raw[i] = y;
  };
  root.updateMatrixWorld(true);
  root.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry.index) return;
    const { index, attributes: { position } } = mesh.geometry;
    for (let t = 0; t < index.count; t += 3) {
      for (let k = 0; k < 3; k++)
        p[k].fromBufferAttribute(position, index.getX(t + k)).applyMatrix4(mesh.matrixWorld);
      const [a, b, c] = p;
      // Enough samples for the triangle to leave no hole in the grid.
      const reach = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      const n = Math.min(24, Math.max(1, Math.ceil(reach / CELL)));
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const u = i / n, v = j / n, w = 1 - u - v;
          put(a.x * u + b.x * v + c.x * w, a.y * u + b.y * v + c.y * w, a.z * u + b.z * v + c.z * w);
        }
    }
  });
  // Widen, then soften, so that no line clips an edge.
  const pass = (from, rx, rz, pick) => {
    const to = new Float32Array(from.length);
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        let max = 0, sum = 0, weight = 0;
        for (let dr = -rz; dr <= rz; dr++)
          for (let dc = -rx; dc <= rx; dc++) {
            const rr = r + dr, cc = c + dc;
            const v = rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS ? 0 : from[rr * COLS + cc];
            const w = (1 - Math.abs(dr) / (rz + 1)) * (1 - Math.abs(dc) / (rx + 1));
            max = Math.max(max, v); sum += v * w; weight += w;
          }
        to[r * COLS + c] = pick ? max : sum / weight;
      }
    return to;
  };
  const map = pass(pass(raw, 1, 3, true), 3, 7, false);
  return (x, z) => {
    const c = Math.round((x - X0) / CELL), r = (z - Z0) / CELL;
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS - 1) return 0;
    const i = Math.floor(r), f = r - i;
    return map[i * COLS + c] * (1 - f) + map[(i + 1) * COLS + c] * f;
  };
}

/**
 * One line of air starting at (x, y0), with the flaps open or closed: its
 * points, and how much the flaps bend it at each, from 0 to 1.
 */
export function flowLine(height, wings, x, y0, open) {
  const { front, rear } = wings;
  const points = [], bend = [];
  const step = (TO - FROM) / (POINTS - 1);
  const across = 1 - smooth(Math.abs(x), 46, 72);
  let atWing = null;
  // Behind a bump the air comes back down slowly.
  let last = 0;
  const roof = Array.from({ length: POINTS }, (_, i) =>
    (last = Math.max(height(x, FROM + i * step), last * Math.exp(-step / (open ? 150 : 200)))));
  // The higher the line, the less it feels each bump.
  let path = roof.map((h) => Math.hypot(h, y0) + 2);
  const reach = Math.round(4 + y0 / 9);
  for (let turn = 0; turn < 3; turn++) {
    path = path.map((_, i) => {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += path[Math.min(POINTS - 1, Math.max(0, i + k))];
      return sum / (2 * reach + 1);
    });
    if (turn < 2) path = path.map((y, i) => Math.max(y, roof[i] + 2));
  }
  for (let i = 0; i < POINTS; i++) {
    const z = FROM + i * step;
    let y = path[i];
    // Front flaps: a kick upwards, soon absorbed by the wheels and the nose.
    const f = Math.max(0, z - front.z[0]);
    const low = Math.exp(-((y0 / 38) ** 2)) * (Math.abs(x) > 14 ? 1 : 0.3);
    const kick = (open ? 3 : 30) * low * (1 - Math.exp(-f / 28)) * Math.exp(-f / 130);
    y += kick;
    // Rear flaps: upright they throw the air up, flat they let it through.
    const s = z - rear.z[0];
    if (s >= 0 && atWing === null) atWing = y;
    let up = 0;
    if (s > 0) {
      const near = across * Math.exp(-(((atWing - rear.y[1]) / 34) ** 2));
      up = near * (open ? 8 : 135) * (1 - Math.exp(-((s / 95) ** 1.5)));
      bend.push(near * smooth(s, 0, 40));
    } else bend.push(low * smooth(f, 0, 25) * (1 - smooth(f, 60, 170)));
    points.push(x, y + up, z);
  }
  return { points, bend };
}

/** Swirl leaving the top corner of a rear endplate. */
function swirl(rear, half, side, strand, open) {
  const points = [], bend = [];
  const start = rear.z[1] - 6;
  for (let i = 0; i < POINTS; i++) {
    const s = (i / (POINTS - 1)) * (TO - start);
    const r = open ? 1 + 2 * smooth(s, 0, 200) : 1.5 + 17 * smooth(s, 0, 240);
    const a = side * (s / 19 + (strand * Math.PI * 2) / 3);
    const rise = open ? 0.03 : 0.3;
    points.push(
      side * (half - (open ? 0 : 0.05) * s) + r * Math.cos(a),
      rear.y[1] - 2 + rise * s + r * Math.sin(a),
      start + s,
    );
    bend.push(1);
  }
  return { points, bend };
}

const VERTEX = `
attribute vec3 next, openAt, openNext;
attribute vec4 info; // side, 0..1 along the line, phase, bend
attribute vec2 power; // brightness closed, open
uniform float open, time, width, smoke;
varying float vSide, vAlong, vPhase, vBend, vPower;
vec3 shake(vec3 p, float phase) {
  // Closed flaps leave a rough wake, open ones a clean one.
  float a = smoothstep(150., 480., p.z) * info.w * mix(9., 1.2, open);
  float k = p.z * .035 - time * 7.;
  return p + a * vec3(sin(k + phase * 40.), cos(k * 1.3 + phase * 70.), 0.);
}
void main() {
  vec3 p = shake(mix(position, openAt, open), info.z);
  vec3 q = shake(mix(next, openNext, open), info.z);
  vec4 a = modelViewMatrix * vec4(p, 1.), b = modelViewMatrix * vec4(q, 1.);
  vec3 n = normalize(cross(normalize(b.xyz - a.xyz), normalize(a.xyz)));
  float grow = mix(1., .55 + .9 * info.y, smoke);
  a.xyz += n * info.x * width * grow;
  vSide = info.x; vAlong = info.y; vPhase = info.z; vBend = info.w;
  vPower = mix(power.x, power.y, open);
  gl_Position = projectionMatrix * a;
}`;

const FRAGMENT = `
uniform float open, travel, smoke, still, strength; uniform vec3 calm, bent;
varying float vSide, vAlong, vPhase, vBend, vPower;
float hash(float n) { return fract(sin(n) * 43758.5453); }
float noise(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f)); }
void main() {
  float ends = smoothstep(0., .12, vAlong) * (1. - smoothstep(.72, 1., vAlong));
  float edge = 1. - abs(vSide);
  // A bright head and its fading tail, over a faint continuous thread.
  float d = fract(travel + vPhase - vAlong * 2.2);
  float head = pow(1. - d, 3.) * smoothstep(0., .03, d);
  float line = smoothstep(0., .6, edge) * mix(.13 + .87 * head, .5, still);
  float puff = noise((vAlong * 2.2 - travel) * 9. + vPhase * 50.);
  float fog = edge * edge * (.10 + .30 * puff * mix(1., .6, still));
  float a = mix(line, fog, smoke) * ends * vPower * strength;
  gl_FragColor = vec4(mix(calm, bent, clamp(vBend, 0., 1.)), a);
  #include <colorspace_fragment>
}`;

/** Shown by `step()`: "lines", "smoke" or "off". */
export class Wind {
  /** `car` must have its flaps closed. */
  constructor(car, zones, still) {
    const rear = zones.slice(1).reduce(
      (all, { y, z }) => ({
        y: [Math.min(all.y[0], y[0]), Math.max(all.y[1], y[1])],
        z: [Math.min(all.z[0], z[0]), Math.max(all.z[1], z[1])],
      }),
      { y: [999, 0], z: [999, 0] },
    );
    const height = outline(car, rear);
    const wings = { front: zones[0], rear };
    const lines = [];
    const add = (make, closed, open) => lines.push([make(false), make(true), closed, open]);
    // Seeded, so that the picture is the same at each visit.
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [y0, every, light] of [[9, 12, 0.8], [32, 15, 0.7], [60, 17, 0.65], [88, 20, 0.55], [122, 30, 0.35]])
      for (let x = -99; x <= 99; x += every) {
        const xx = x + (random() - 0.5) * 5, yy = y0 + (random() - 0.5) * 9;
        add((open) => flowLine(height, wings, xx, yy, open), light, light);
      }
    for (const side of [-1, 1])
      for (let k = 0; k < 3; k++) add((open) => swirl(rear, 49, side, k, open), 1, 0.12);

    const n = lines.length * POINTS * 2;
    const data = {
      position: new Float32Array(n * 3), next: new Float32Array(n * 3),
      openAt: new Float32Array(n * 3), openNext: new Float32Array(n * 3),
      info: new Float32Array(n * 4), power: new Float32Array(n * 2),
    };
    const index = [];
    let v = 0;
    for (const [closed, open, pc, po] of lines) {
      const phase = random();
      for (let i = 0; i < POINTS; i++) {
        for (const side of [-1, 1]) {
          for (const [at, to, { points }] of [["position", "next", closed], ["openAt", "openNext", open]])
            for (let k = 0; k < 3; k++) {
              const here = points[i * 3 + k];
              data[at][v * 3 + k] = here;
              data[to][v * 3 + k] =
                i < POINTS - 1 ? points[(i + 1) * 3 + k] : 2 * here - points[(i - 1) * 3 + k];
            }
          data.info.set([side, i / (POINTS - 1), phase, closed.bend[i]], v * 4);
          data.power.set([pc, po], v * 2);
          v++;
        }
        if (i < POINTS - 1) index.push(v - 2, v - 1, v, v - 1, v + 1, v);
      }
    }
    const geometry = new THREE.BufferGeometry();
    for (const name in data)
      geometry.setAttribute(name, new THREE.BufferAttribute(data[name], data[name].length / n));
    geometry.setIndex(index);
    const u = (this.uniforms = {
      open: { value: 0 }, time: { value: 0 }, travel: { value: 0 },
      width: { value: 0.75 }, smoke: { value: 0 }, strength: { value: 0 }, still: { value: still ? 1 : 0 },
      calm: { value: new THREE.Color("#dfe7f2") }, bent: { value: new THREE.Color("#00D2BE") },
    });
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
  }

  /** Advances by `dt` seconds. Returns whether there is something to animate. */
  step(dt, style, open) {
    const u = this.uniforms;
    const still = u.still.value;
    // A new style fades in once the previous one is gone.
    if (style !== "off" && (still || !u.strength.value)) {
      u.smoke.value = style === "smoke" ? 1 : 0;
      u.width.value = style === "smoke" ? 6 : 0.75;
    }
    const shown = style !== "off" && u.smoke.value === (style === "smoke" ? 1 : 0);
    const fade = still ? 1 : dt / FADE_SECONDS;
    u.strength.value = THREE.MathUtils.clamp(u.strength.value + (shown ? fade : -fade), 0, 1);
    this.mesh.visible = u.strength.value > 0;
    u.open.value = open;
    if (still) return false;
    u.time.value += dt;
    // Faster on the straight: so is the car.
    u.travel.value += dt * (0.85 + 0.95 * open);
    return this.mesh.visible || style !== "off";
  }
}
