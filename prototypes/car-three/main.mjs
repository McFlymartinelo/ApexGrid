import { Car3D } from "../../src/lib/car-3d/renderer.mjs";
import { ThreeCar } from "../../src/lib/car-3d/studio.mjs";

const VIEWS = {
  carte: { yaw: 0.82, pitch: 0.2, dist: 0.635, tx: 0, ty: 30, tz: -9 },
  nez: { yaw: 0.5, pitch: 0.12, dist: 0.3, tx: 0, ty: 35, tz: -150 },
  roue: { yaw: 1.25, pitch: 0.12, dist: 0.2, tx: 70, ty: 36, tz: -150 },
  flanc: { yaw: 1.5, pitch: 0.16, dist: 0.34, tx: 20, ty: 48, tz: 40 },
  arriere: { yaw: 2.5, pitch: 0.24, dist: 0.5, tx: 0, ty: 36, tz: 60 },
};
const PAINT = [16, "#FFD700", "#E8002D"];
const $ = (id) => document.getElementById(id);
const before = new Car3D($("before"), { still: true, font: "Arial, sans-serif" });
const after = new ThreeCar($("after"));
const view = { ...VIEWS.carte };

before.paint("FER", ...PAINT);
const start = performance.now();
after.paint("FER", before.lv, PAINT[1], PAINT[2]);

function render() {
  Object.assign(before, view);
  Object.assign(before.t, view);
  before.draw();
  after.draw(view);
}
let queued = 0;
const wake = () => {
  queued ||= requestAnimationFrame(() => {
    queued = 0;
    render();
  });
};
render();
const firstFrame = performance.now() - start;

for (const canvas of [$("before"), $("after")]) {
  let from = null;
  canvas.addEventListener("pointerdown", (e) => {
    from = [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!from) return;
    const k = 5 / canvas.clientWidth;
    view.yaw += (e.clientX - from[0]) * k;
    view.pitch = Math.max(
      0.04,
      Math.min(1.5, view.pitch + (e.clientY - from[1]) * k * 0.6),
    );
    from = [e.clientX, e.clientY];
    wake();
  });
  const end = () => (from = null);
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
}
window.addEventListener("resize", wake);
document.querySelectorAll("[data-view]").forEach((button) =>
  button.addEventListener("click", () => {
    Object.assign(view, VIEWS[button.dataset.view]);
    wake();
  }),
);

let loaded = null,
  turn = false;
async function showModel() {
  const info = await after.load(loaded.buffer, { turn });
  $("name").textContent = loaded.name;
  $("result").textContent =
    `${loaded.name} : ${Math.round(info.triangles).toLocaleString("fr")} triangles, ${(loaded.buffer.byteLength / 1e6).toFixed(1)} Mo.`;
  render();
  return info;
}
$("file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  loaded = { name: file.name, buffer: await file.arrayBuffer() };
  try {
    await showModel();
  } catch (error) {
    $("result").textContent = `Impossible de lire ${file.name} : ${error.message}`;
  }
});
$("turn").addEventListener("click", () => {
  if (!loaded) return;
  turn = !turn;
  showModel();
});
window.openModel = async (url, flip = false) => {
  turn = flip;
  loaded = { name: url, buffer: await (await fetch(url)).arrayBuffer() };
  return showModel();
};

/** Milliseconds per frame, GPU included: readPixels waits for the drawing. */
function cost(gl, draw) {
  const px = new Uint8Array(4),
    times = [];
  for (let i = 0; i < 70; i++) {
    view.yaw += (Math.PI * 2) / 70;
    const t = performance.now();
    draw();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (i >= 10) times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  return { median: times[30], p95: times[57] };
}
window.measure = () => {
  const saved = { ...view };
  const old = cost(before.gl, () => {
    Object.assign(before, view);
    before.draw();
  });
  const neu = cost(after.renderer.getContext(), () => after.draw(view));
  Object.assign(view, saved);
  render();
  return { avant: old, three: neu, firstFrame, calls: after.renderer.info.render };
};
$("measure").addEventListener("click", () => {
  $("result").textContent = "Mesure en cours…";
  setTimeout(() => {
    const m = window.measure(),
      f = (x) => `${x.median.toFixed(1)} ms (95 % sous ${x.p95.toFixed(1)} ms)`;
    $("result").textContent =
      `Par image : actuel ${f(m.avant)}, Three.js ${f(m.three)}. Sous 16,7 ms, l'affichage tient 60 images par seconde.`;
  }, 50);
});
