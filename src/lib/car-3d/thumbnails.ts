import type { CarKey } from "./specs";

/** CSS size of a card thumbnail; rendered at 3x. */
export const THUMBNAIL_WIDTH = 150;
export const THUMBNAIL_HEIGHT = 86;

const images = new Map<CarKey, Promise<string | null>>();
let queue: { car: CarKey; resolve: (src: string | null) => void }[] = [];
let running = false;

const pause = () => new Promise((resolve) => setTimeout(resolve, 16));

async function run() {
  if (running) return;
  running = true;
  try {
    const { Car3D } = await import("./renderer.mjs");
    const canvas = document.createElement("canvas");
    const viewer = new Car3D(canvas, {
      still: true,
      small: true,
      ring: 0,
      w: THUMBNAIL_WIDTH,
      h: THUMBNAIL_HEIGHT,
      dpr: 3,
    });
    if (viewer.gl) {
      viewer.go({ yaw: 0.82, pitch: 0.2, dist: 0.62, ty: 30 }, true);
      // One car per tick, so the page stays responsive on a phone.
      for (let job = queue.shift(); job; job = queue.shift()) {
        viewer.paint(job.car, null);
        viewer.draw();
        job.resolve(canvas.toDataURL("image/webp", 0.92));
        await pause();
      }
      viewer.stop();
    }
  } catch {
    // Offline before the first download, or no WebGL: cards stay without a car.
  } finally {
    running = false;
    const missed = queue;
    queue = [];
    for (const job of missed) {
      images.delete(job.car);
      job.resolve(null);
    }
  }
}

/** Renders each car once per page load with a single shared WebGL context. */
export function carThumbnail(car: CarKey): Promise<string | null> {
  const known = images.get(car);
  if (known) return known;
  const image = new Promise<string | null>((resolve) => {
    queue.push({ car, resolve });
  });
  images.set(car, image);
  void run();
  return image;
}
