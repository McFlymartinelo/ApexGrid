import { describe, expect, it } from "vitest";

import { FLAP_ZONES } from "@/lib/car-3d/flap-zones";
// @ts-expect-error untyped module, only used by the viewer
import { flowLine } from "@/lib/car-3d/wind.mjs";

const [front, rear] = FLAP_ZONES.FER!;
type Line = { points: number[]; bend: number[] };
const line = (height: () => number, x: number, y: number, open: boolean): Line =>
  flowLine(height, { front, rear }, x, y, open);
const last = ({ points }: Line) => points[points.length - 2]!;

describe("flowLine", () => {
  it("throws the air up behind closed flaps, and hardly behind open ones", () => {
    const closed = last(line(() => 0, 0, 92, false));
    const open = last(line(() => 0, 0, 92, true));
    expect(closed - 92).toBeGreaterThan(100);
    expect(open - 92).toBeLessThan(15);
  });

  it("leaves the air beside the rear wing alone", () => {
    expect(last(line(() => 0, 95, 92, false))).toBeCloseTo(94, 0);
  });

  it("stays above the bodywork", () => {
    for (const open of [false, true]) {
      const { points } = line(() => 60, 0, 9, open);
      for (let i = 1; i < points.length; i += 3) expect(points[i]).toBeGreaterThan(60);
    }
  });
});
