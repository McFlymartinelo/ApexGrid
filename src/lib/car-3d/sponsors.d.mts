import type { CarKey } from "./specs";

/** See sponsors.mjs for the areas and options. */
export type Sponsor = readonly [
  area: "F" | "N" | "W" | "R" | "E",
  text: string,
  z: number,
  position: number,
  size: number,
  color: string,
  options?: {
    r?: number;
    w?: number;
    f?: string;
    i?: 1;
    o?: 0 | 1;
    bg?: readonly [color: string, radius: number];
  },
];

export const SPONSORS: Record<CarKey, readonly Sponsor[]>;
