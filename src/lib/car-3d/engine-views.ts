import type { CarSpec, EnginePartId } from "./specs";

type Range = readonly [number, number];
type Point = readonly [number, number, number];

/** Studio centimetres: y up, z towards the rear, both sides of the car alike. */
export type EngineView = {
  /** Material of the engine modelled under the bodywork. */
  material?: RegExp;
  /** Parts taken from our own car, where the model has none. */
  own: readonly (EnginePartId | "box")[];
  /**
   * Our turbo goes behind this z, without its manifolds, which the model has.
   * The casing of the model's gearbox makes way for it.
   */
  turboFrom?: number;
  /** Where the modelled parts are, to highlight them. */
  zones: Partial<Record<EnginePartId, { y: Range; z: Range }>>;
  /** Markers that differ from ENGINE_PARTS. */
  points: Partial<Record<EnginePartId, Point>>;
};

/** Seven models come with a V6, but only the Ferrari with its turbo. */
const MODELLED: EngineView = {
  material: /(^|_)generics/,
  own: ["turbo", "mguk", "batt"],
  turboFrom: 113,
  zones: { ice: { y: [14, 58], z: [56, 107] } },
  points: { ice: [-20, 52, 84] },
};
const FERRARI: EngineView = {
  ...MODELLED,
  own: ["mguk", "batt"],
  zones: { ...MODELLED.zones, turbo: { y: [52, 72], z: [108, 135] } },
  points: { ...MODELLED.points, turbo: [0, 64, 122] },
};

/** The Haas and the Williams are empty: they get our whole power unit. */
const EMPTY: EngineView = {
  own: ["ice", "turbo", "mguk", "batt", "box"],
  zones: {},
  points: {},
};

export const ENGINE_VIEWS: Partial<Record<CarSpec["key"], EngineView>> = {
  FER: FERRARI,
  RBR: MODELLED,
  MCL: MODELLED,
  MER: MODELLED,
  AUD: MODELLED,
  AST: MODELLED,
  CAD: MODELLED,
  HAA: EMPTY,
  WIL: EMPTY,
};
