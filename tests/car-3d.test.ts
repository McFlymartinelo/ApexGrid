import { describe, expect, it } from "vitest";

import { AMBIENT_OCCLUSION } from "@/lib/car-3d/ambient-occlusion.mjs";
import { buildCar, CAR_SHAPES } from "@/lib/car-3d/geometry.mjs";
import { LIVERIES } from "@/lib/car-3d/liveries.mjs";
import { SPONSORS } from "@/lib/car-3d/sponsors.mjs";
import { CAR_SEASON, carSpec, type CarKey } from "@/lib/car-3d/specs";

const TEAMS_2026 = [
  "mercedes",
  "ferrari",
  "red_bull",
  "mclaren",
  "rb",
  "alpine",
  "haas",
  "audi",
  "williams",
  "aston_martin",
  "cadillac",
];

describe("carSpec", () => {
  it("gives each 2026 team its own car, shape and livery", () => {
    const keys = TEAMS_2026.map((id) => carSpec(id, CAR_SEASON)!.key);
    expect(new Set(keys).size).toBe(11);
    expect(Object.keys(CAR_SHAPES).sort()).toEqual([...keys].sort());
    expect(Object.keys(LIVERIES).sort()).toEqual([...keys].sort());
    expect(Object.keys(SPONSORS).sort()).toEqual([...keys].sort());
  });

  it("accepts the racing_bulls alias", () => {
    expect(carSpec("racing_bulls", CAR_SEASON)).toBe(carSpec("rb", CAR_SEASON));
  });

  it("falls back to null for another season or an unknown team", () => {
    expect(carSpec("ferrari", CAR_SEASON + 1)).toBeNull();
    expect(carSpec("sauber", CAR_SEASON)).toBeNull();
    expect(carSpec("toString", CAR_SEASON)).toBeNull();
    expect(carSpec(null, CAR_SEASON)).toBeNull();
  });
});

describe("3D car", () => {
  it.each(Object.keys(CAR_SHAPES) as CarKey[])("builds a valid %s", (key) => {
    const car = buildCar(key, LIVERIES[key]);
    // Fails when the geometry changed without running `npm run car:ao`.
    expect(car._n).toBe(AMBIENT_OCCLUSION.length);

    for (const group of Object.values(car)) {
      if (typeof group === "number") continue;
      const vertices = group.p.length / 3;
      // Index buffers are 16 bits.
      expect(vertices).toBeLessThan(65_536);
      expect(group.p.every(Number.isFinite)).toBe(true);
      expect(group.n.every(Number.isFinite)).toBe(true);
      expect(group.i.every((index) => index < vertices)).toBe(true);
    }
  });

  it.each(Object.keys(LIVERIES) as CarKey[])("paints the %s livery", (key) => {
    const paths: string[] = [];
    const draw = (color: unknown, path: string) => {
      expect(color).toBeTruthy();
      paths.push(path);
    };
    for (const side of [0, 1] as const) {
      LIVERIES[key].T(draw, () => "gradient", side);
      LIVERIES[key].F(draw, () => "gradient", side);
    }
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.join("")).not.toMatch(/NaN|undefined/);
  });
});
