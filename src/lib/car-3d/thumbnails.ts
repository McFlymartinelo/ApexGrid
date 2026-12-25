import type { CarOptions, CarView } from "./renderer.mjs";
import { DRIVER_ACCENTS, type CarKey } from "./specs";

type Shot = {
  /** CSS size, rendered at 3x. */
  width: number;
  height: number;
  view: CarView;
  /** One image per accent (helmet and T-camera colour). */
  accents: readonly string[];
};

/** Three-quarter view of the constructor cards. */
export const CARD_SHOT = {
  width: 150,
  height: 86,
  view: { yaw: 0.82, pitch: 0.2, dist: 0.635, ty: 30, tz: -9 },
  accents: [DRIVER_ACCENTS[0]],
} as const satisfies Shot;

/** Top view, nose up, of the starting grid: one image per team driver. */
export const GRID_SHOT = {
  width: 48,
  height: 110,
  view: { yaw: Math.PI, pitch: 1.5, dist: 0.36, ty: 0, tz: -10 },
  accents: DRIVER_ACCENTS,
} as const satisfies Shot;

type Images = readonly string[] | null;

const pause = () => new Promise((resolve) => setTimeout(resolve, 16));

export type CarImages = (
  car: CarKey,
  /** Race number painted on the car; null leaves it blank. */
  raceNumber?: number | null,
) => Promise<Images>;

/**
 * Renders each car and number once per page load with a single shared WebGL
 * context.
 */
function createStudio(shot: Shot): CarImages {
  const images = new Map<string, Promise<Images>>();
  let queue: {
    id: string;
    car: CarKey;
    raceNumber: number | null;
    resolve: (images: Images) => void;
  }[] = [];
  let running = false;

  async function run() {
    if (running) return;
    running = true;
    try {
      const { Car3D } = await import("./renderer.mjs");
      const canvas = document.createElement("canvas");
      const options: CarOptions = {
        still: true,
        small: true,
        ring: 0,
        w: shot.width,
        h: shot.height,
        dpr: 3,
        font: getComputedStyle(document.body).fontFamily,
      };
      const viewer = new Car3D(canvas, options);
      if (viewer.gl) {
        viewer.go(shot.view, true);
        // One car per tick, so the page stays responsive on a phone.
        for (let job = queue.shift(); job; job = queue.shift()) {
          const { car, raceNumber, resolve } = job;
          resolve(
            shot.accents.map((accent) => {
              viewer.paint(car, raceNumber, accent);
              viewer.draw();
              return canvas.toDataURL("image/webp", 0.92);
            }),
          );
          await pause();
        }
        viewer.stop();
      }
    } catch {
      // Offline before the first download, or no WebGL: callers get null.
    } finally {
      running = false;
      const missed = queue;
      queue = [];
      for (const job of missed) {
        images.delete(job.id);
        job.resolve(null);
      }
    }
  }

  return (car, raceNumber = null) => {
    const id = `${car}:${raceNumber ?? ""}`;
    const known = images.get(id);
    if (known) return known;
    const image = new Promise<Images>((resolve) => {
      queue.push({ id, car, raceNumber, resolve });
    });
    images.set(id, image);
    void run();
    return image;
  };
}

export const cardImages = createStudio(CARD_SHOT);
export const gridImages = createStudio(GRID_SHOT);
