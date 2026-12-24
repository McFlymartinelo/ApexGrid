import type { CarKey } from "./specs";

export type CarMeshGroup = {
  /** Positions, normals, colours + material. */
  p: number[];
  n: number[];
  c: number[];
  /** Triangle indices. */
  i: number[];
  /** Source vertex id of each vertex, used by the baked occlusion. */
  b: number[];
  f: number[];
};

export const CAR_SHAPES: Record<CarKey, unknown>;

/** `_n` is the number of source vertices; every other key is a mesh group. */
export function buildCar(
  car: CarKey,
  livery: object,
): Record<string, CarMeshGroup> & { _n: number };
