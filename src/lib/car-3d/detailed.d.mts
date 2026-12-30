import type { EngineView } from "./engine-views";
import type { FlapZone } from "./flap-zones";
import type { Car3D, CarOptions } from "./renderer.mjs";

export type WindStyle = "lines" | "smoke" | "off";

/** The part of Car3D that the constructor sheet drives. */
export type CarViewer = Pick<
  Car3D,
  "tg" | "tf" | "sel" | "mark" | "paint" | "proj" | "go" | "wake" | "bind" | "stop"
> & {
  readonly gl: unknown;
  /** Only on external models: our own car has no wind. */
  wind?: WindStyle;
};

export class DetailedCar implements CarViewer {
  constructor(canvas: HTMLCanvasElement, options?: CarOptions);
  readonly gl: unknown;
  tg: number;
  tf: number;
  sel: string;
  mark: number;
  wind: WindStyle;
  /** Rejects when the file is missing or unreadable. */
  open(
    url: string,
    signal?: AbortSignal,
    flaps?: readonly FlapZone[],
    engine?: EngineView,
  ): Promise<void>;
  paint: Car3D["paint"];
  proj: Car3D["proj"];
  go: Car3D["go"];
  wake(): void;
  bind(): void;
  stop(): void;
}
