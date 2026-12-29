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
  /** Same, closer than this |x|, where the flap merges with the nose. */
  core?: number;
  /** Hinge line, as [y, z], and angle in radians when fully open. */
  hinge: readonly [number, number];
  angle: number;
};

/** Rear flaps in one assembly, which flips over instead of opening. */
const flip = (
  y: FlapZone["y"],
  z: FlapZone["z"],
  hinge: FlapZone["hinge"],
  degrees: number,
): FlapZone => ({ y, z, hinge, angle: (degrees * Math.PI) / 180 });

/** The Haas and the Williams are the same car under two liveries. */
const HAAS_WILLIAMS: readonly FlapZone[] = [
  { y: [12.5, 37], z: [-260, -223], hinge: [27, -250], angle: 0.25 },
  { y: [79.8, 93.5], z: [207.5, 228], hinge: [92.7, 227], angle: 0.5 },
];

/**
 * Teams whose model can open its wings; the others show our own car. In each
 * list the front comes first: both flaps lie down together behind the main
 * plane. At the rear each flap turns about its trailing edge, which opens the
 * slots, except on the wings that flip.
 */
export const FLAP_ZONES: Partial<Record<CarSpec["key"], readonly FlapZone[]>> = {
  FER: [
    { y: [21.5, 39], z: [-252, -205], span: 60.5, hinge: [25, -240], angle: 0.28 },
    // The "Macarena" wing: up and over to the rear, ending upside down behind
    // the main plane. The real hinge is not published: this one clears the main
    // plane all the way.
    flip([83.5, 100], [220, 242], [94, 238], 225),
  ],
  RBR: [
    { y: [19, 34.5], z: [-258.5, -208], hinge: [21.5, -239], angle: 0.22 },
    // Rolls forward by 110 to 120 degrees and ends above the endplates.
    flip([84, 98.2], [226, 244.5], [94, 228], -115),
  ],
  MCL: [
    { y: [21.5, 39.5], z: [-262, -211], span: 61, hinge: [27, -241], angle: 0.28 },
    // Rolls forward like the Red Bull; its angle is not published.
    flip([87, 103], [229.5, 247.5], [98, 235], -115),
  ],
  MER: [
    { y: [18.5, 35], z: [-267, -219], span: 60, core: 11, hinge: [27, -254], angle: 0.25 },
    { y: [84, 94.3], z: [229, 242.7], hinge: [92, 241.5], angle: 0.38 },
    { y: [90, 99.2], z: [238, 245], hinge: [98.4, 243.5], angle: 0.75 },
  ],
  AUD: [
    { y: [21.5, 33.5], z: [-259.5, -208.5], span: 62, hinge: [24, -238], angle: 0.2 },
    { y: [83.8, 94.7], z: [216.5, 242], hinge: [92.3, 241.3], angle: 0.25 },
    { y: [91.5, 99.5], z: [236, 244.5], hinge: [99, 243.7], angle: 0.75 },
  ],
  AST: [
    { y: [15.8, 29.5], z: [-267.5, -208.5], span: 60, hinge: [21, -247], angle: 0.25 },
    { y: [85, 95], z: [222, 245], hinge: [94.2, 242.5], angle: 0.3 },
    { y: [92.5, 100.4], z: [238.8, 246.5], hinge: [99.7, 245.2], angle: 0.75 },
  ],
  CAD: [
    { y: [18.9, 37.5], z: [-262.5, -212.5], span: 60, core: 3, hinge: [28, -248], angle: 0.25 },
    { y: [82.8, 93], z: [214, 240.6], hinge: [91.5, 239.5], angle: 0.22 },
    { y: [90.2, 99], z: [236.3, 244.2], hinge: [98.5, 243.3], angle: 0.75 },
  ],
  HAA: HAAS_WILLIAMS,
  WIL: HAAS_WILLIAMS,
};
