import type { FlapZone } from "./flap-zones";
import type { Car3D, CarOptions } from "./renderer.mjs";

/** The part of Car3D that the constructor sheet drives. */
export type CarViewer = Pick<
  Car3D,
  "tg" | "tf" | "sel" | "mark" | "paint" | "go" | "wake" | "bind" | "stop"
> & { readonly gl: unknown };

export class DetailedCar implements CarViewer {
  constructor(canvas: HTMLCanvasElement, options?: CarOptions);
  readonly gl: unknown;
  tg: number;
  tf: number;
  sel: string;
  mark: number;
  /** Rejects when the file is missing or unreadable. */
  open(
    url: string,
    signal?: AbortSignal,
    flaps?: readonly FlapZone[],
  ): Promise<void>;
  paint: Car3D["paint"];
  go: Car3D["go"];
  wake(): void;
  bind(): void;
  stop(): void;
}
