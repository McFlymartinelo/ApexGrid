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
    // Rear: each flap turns about its trailing edge, which opens the slots.
    { y: [83.5, 94.5], z: [220, 236.5], hinge: [92.3, 235.3], angle: 0.36 },
    { y: [91, 100], z: [230, 242], hinge: [98.6, 239.3], angle: 0.55 },
  ],
};
