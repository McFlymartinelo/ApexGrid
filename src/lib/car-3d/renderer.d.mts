import type { CarKey } from "./specs";

export type CarView = {
  yaw?: number;
  pitch?: number;
  dist?: number;
  tx?: number;
  ty?: number;
  tz?: number;
};

export type CarOptions = {
  /** Jump straight to the target view (reduced motion, thumbnails). */
  still?: boolean;
  /** Half-resolution livery and shadow map. */
  small?: boolean;
  /** 0 hides the team-coloured ring on the ground. */
  ring?: 0;
  /** Fixed CSS size, for an offscreen canvas. */
  w?: number;
  h?: number;
  dpr?: number;
  /** CSS font-family of the race number. */
  font?: string;
  onDraw?: (car: Pick<Car3D, "proj">, width: number, height: number) => void;
  /** The user turned the car by hand. */
  onTurn?: () => void;
  /** The browser dropped the WebGL context: create a new viewer. */
  onLost?: () => void;
};

export class Car3D {
  constructor(canvas: HTMLCanvasElement, options?: CarOptions);
  /** Null when WebGL is unavailable. */
  readonly gl: WebGLRenderingContext | null;
  /** Target body transparency, 0 (solid) to 1 (engine visible). */
  tg: number;
  /** Target flap opening, 0 (corner) to 1 (straight). */
  tf: number;
  /** Highlighted power unit part. */
  sel: string;
  /** -1 paints the moving flaps turquoise. */
  mark: number;
  paint(
    car: CarKey,
    raceNumber: number | null,
    accent?: string,
    teamColor?: string,
  ): void;
  go(view: CarView, immediate?: boolean): void;
  draw(): void;
  wake(): void;
  /** Projects a point of the scene to CSS pixels. */
  proj(
    point: readonly number[],
    width: number,
    height: number,
  ): [number, number];
  /** Enables drag and arrow-key rotation. */
  bind(): void;
  stop(): void;
}
