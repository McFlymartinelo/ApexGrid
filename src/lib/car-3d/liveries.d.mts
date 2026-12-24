import type { CarKey } from "./specs";

type Draw = (color: unknown, path: string) => void;
type Gradient = (from: number, to: number, colors: string[]) => unknown;

export type Livery = {
  /** Base colour. */
  b: string;
  T: (draw: Draw, gradient: Gradient, right: 0 | 1) => void;
  F: (draw: Draw, gradient: Gradient, right: 0 | 1) => void;
};

export const LIVERIES: Record<CarKey, Livery>;
