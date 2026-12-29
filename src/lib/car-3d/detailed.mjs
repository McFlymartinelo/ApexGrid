/**
 * Shows an external GLB in the Three.js studio, behind the API of Car3D used by
 * the constructor sheet.
 */
import * as THREE from "three";

import { ThreeCar } from "./studio.mjs";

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
    // Written by the sheet; the model has no power unit.
    this.tg = this.tf = this.mark = this.flap = 0;
    this.sel = "";
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (this.dead) return;
      this.dead = true;
      options.onLost?.();
    });
  }

  async open(url, signal, flaps) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    await this.load(await response.arrayBuffer(), { flaps });
  }

  /** The livery and race number belong to the model. */
  paint(_car, _raceNumber, _accent, teamColor) {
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
      const swing = this.tf - this.flap;
      if (swing) {
        moving += Math.abs(swing);
        const step = this.o.still ? 1 : dt / FLAP_SECONDS;
        this.flap += THREE.MathUtils.clamp(swing, -step, step);
        this.openFlaps(THREE.MathUtils.smoothstep(this.flap, 0, 1));
      }
      this.flapTint.value = this.mark ? 1 : 0;
      this.draw(this.view);
      if (moving > 0.0008) this.raf = requestAnimationFrame(frame);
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
  }

  stop() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.resize?.disconnect();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
