/**
 * Shows an external GLB in the Three.js studio, behind the API of Car3D used by
 * the constructor sheet.
 */
import * as THREE from "three";

import { PowerUnit } from "./power-unit.mjs";
import { carMeshes, ThreeCar } from "./studio.mjs";
import { Wind } from "./wind.mjs";

const VIEW = ["yaw", "pitch", "dist", "tx", "ty", "tz"];
/** Slower than the real 0.4 s, to let the movement be seen. */
const FLAP_SECONDS = 1;

export class DetailedCar extends ThreeCar {
  constructor(canvas, options = {}) {
    super(canvas, { dpr: options.dpr });
    this.o = options;
    this.gl = this.renderer.getContext();
    this.view = { yaw: 0, pitch: 0.3, dist: 1, tx: 0, ty: 30, tz: 0 };
    this.target = { ...this.view };
    // Written by the sheet, like on Car3D.
    this.tg = this.tf = this.mark = this.flap = this.ghost = 0;
    this.sel = "";
    this.wind = "off";
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (this.dead) return;
      this.dead = true;
      options.onLost?.();
    });
  }

  async open(url, signal, flaps, engine) {
    this.engine = engine;
    this.zones = flaps;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    await this.load(await response.arrayBuffer(), { flaps });
  }

  /** Built on the first visit: our own parts take a moment to generate. */
  showEngine(amount) {
    this.powerUnit ??= new PowerUnit(
      this.model,
      this.car,
      this.engine,
      carMeshes(this.key3d, this.engine.own).map(({ name, kind, geometry }) => ({
        name,
        geometry,
        material: this.materials[kind],
      })),
    );
    this.powerUnit.select(this.sel);
    if (this.powerUnit.show(amount)) this.renderer.shadowMap.needsUpdate = true;
  }

  /** Built on the first visit, with the flaps closed for a moment. */
  blow(dt) {
    const open = THREE.MathUtils.smoothstep(this.flap, 0, 1);
    if (!this.air) {
      if (this.wind === "off" || !this.zones) return false;
      this.openFlaps(0);
      this.air = new Wind(this.car, this.zones, this.o.still);
      this.openFlaps(open);
      this.scene.add(this.air.mesh);
    }
    return this.air.step(dt, this.wind, open);
  }

  /** Projects a point of the scene to CSS pixels. */
  proj(point, w, h) {
    const p = new THREE.Vector3(...point).project(this.camera);
    return [(p.x * 0.5 + 0.5) * w, (0.5 - p.y * 0.5) * h];
  }

  /** The livery and race number belong to the model. */
  paint(car, _raceNumber, _accent, teamColor) {
    this.key3d = car;
    if (teamColor) this.uniforms.team.value.set(teamColor);
    this.wake();
  }

  go(view, immediate) {
    const next = { ...view };
    if (next.yaw !== undefined) {
      const turn = Math.PI * 2;
      next.yaw += Math.round((this.view.yaw - next.yaw) / turn) * turn;
    }
    Object.assign(this.target, next);
    if (immediate) Object.assign(this.view, this.target);
    this.wake();
  }

  wake() {
    if (this.raf || this.dead) return;
    let last = 0;
    const frame = (time) => {
      this.raf = 0;
      if (this.dead) return;
      const dt = last ? Math.min(0.05, (time - last) / 1000) : 0.016;
      last = time;
      const ease = this.o.still ? 1 : 1 - Math.exp(-dt * 6);
      let moving = 0;
      for (const key of VIEW) {
        const delta = this.target[key] - this.view[key];
        moving += Math.abs(delta) / (key[0] === "t" ? 100 : 1);
        this.view[key] += delta * ease;
      }
      const blowing = this.blow(dt);
      const swing = this.tf - this.flap;
      if (swing) {
        moving += Math.abs(swing);
        const step = this.o.still ? 1 : dt / FLAP_SECONDS;
        this.flap += THREE.MathUtils.clamp(swing, -step, step);
        this.openFlaps(THREE.MathUtils.smoothstep(this.flap, 0, 1));
      }
      this.flapTint.value = this.mark ? 1 : 0;
      if (this.engine && (this.tg || this.powerUnit)) {
        const gap = this.tg - this.ghost;
        this.ghost = Math.abs(gap) < 0.004 ? this.tg : this.ghost + gap * ease;
        moving += Math.abs(this.tg - this.ghost);
        this.showEngine(this.ghost);
      }
      this.draw(this.view);
      this.o.onDraw?.(this, this.canvas.clientWidth, this.canvas.clientHeight);
      if (moving > 0.0008 || (blowing && !this.hidden)) this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  turn(yaw, pitch) {
    this.target.yaw += yaw;
    this.target.pitch = THREE.MathUtils.clamp(
      this.target.pitch + pitch,
      0.04,
      1.5,
    );
    this.o.onTurn?.();
    this.wake();
  }

  bind() {
    const canvas = this.canvas;
    let from = null;
    canvas.addEventListener("pointerdown", (e) => {
      from = [e.clientX, e.clientY];
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!from) return;
      const k = 5 / (canvas.clientWidth || 300);
      this.turn(
        (e.clientX - from[0]) * k,
        e.pointerType === "touch" ? 0 : (e.clientY - from[1]) * k * 0.6,
      );
      from = [e.clientX, e.clientY];
    });
    const release = () => {
      from = null;
      canvas.style.cursor = "grab";
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("keydown", (e) => {
      const step = {
        ArrowLeft: [-0.25, 0],
        ArrowRight: [0.25, 0],
        ArrowUp: [0, 0.12],
        ArrowDown: [0, -0.12],
      }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      this.turn(...step);
    });
    this.resize = new ResizeObserver(() => this.wake());
    this.resize.observe(canvas);
    // The wind never settles: stop drawing it once scrolled out of sight.
    this.sight = new IntersectionObserver(([entry]) => {
      this.hidden = !entry.isIntersecting;
      if (!this.hidden) this.wake();
    });
    this.sight.observe(canvas);
  }

  stop() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.resize?.disconnect();
    this.sight?.disconnect();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
