import type { CarSpec } from "./specs";

/**
 * Where the moving flaps of an external model are, in the centimetres of the
 * studio: x to the right, y up, z towards the rear, front axle at z = -160.
 */
export type FlapZone = {
  /** Every separate piece lying wholly in there belongs to the flap. */
  y: readonly [number, number];
  z: readonly [number, number];
  /** Beyond this |x| the flap merges with the endplate: pieces stop there. */
  span?: number;
  /** Hinge line, as [y, z], and angle in radians when fully open. */
  hinge: readonly [number, number];
  angle: number;
};

/** Teams whose model can open its wings; the others show our own car. */
export const FLAP_ZONES: Partial<Record<CarSpec["key"], readonly FlapZone[]>> = {
  FER: [
    // Front: both flaps lie down together behind the main plane.
    { y: [21.5, 39], z: [-252, -205], span: 60.5, hinge: [25, -240], angle: 0.28 },
    // Rear: the "Macarena" wing. Both flaps swing up and over, about 225
    // degrees, and end upside down behind the main plane. The real hinge is not
    // published: this one clears the main plane all the way.
    { y: [83.5, 100], z: [220, 242], hinge: [94, 238], angle: 1.25 * Math.PI },
  ],
};
