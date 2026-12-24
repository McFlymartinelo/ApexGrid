/**
 * Editorial data of the 2026 car sheets. Everything here is specific to that
 * season: a later season falls back to the history-only sheet until its cars
 * are modelled.
 */
export const CAR_SEASON = 2026;

export type CarKey =
  | "MER"
  | "FER"
  | "RBR"
  | "MCL"
  | "RAC"
  | "ALP"
  | "HAA"
  | "AUD"
  | "WIL"
  | "AST"
  | "CAD";

export type CarSpec = {
  key: CarKey;
  chassis: string;
  powerUnit: string;
  base: string;
};

const MERCEDES_PU = "Mercedes-AMG F1 M17";
const FERRARI_PU = "Ferrari 067/6";
const RED_BULL_PU = "Red Bull Ford DM01";

/** Keys follow the Jolpica constructor ids. */
const CAR_SPECS: Record<string, CarSpec> = {
  mercedes: {
    key: "MER",
    chassis: "F1 W17",
    powerUnit: MERCEDES_PU,
    base: "Brackley",
  },
  ferrari: {
    key: "FER",
    chassis: "SF-26",
    powerUnit: FERRARI_PU,
    base: "Maranello",
  },
  red_bull: {
    key: "RBR",
    chassis: "RB22",
    powerUnit: RED_BULL_PU,
    base: "Milton Keynes",
  },
  mclaren: {
    key: "MCL",
    chassis: "MCL40",
    powerUnit: MERCEDES_PU,
    base: "Woking",
  },
  rb: {
    key: "RAC",
    chassis: "VCARB 03",
    powerUnit: RED_BULL_PU,
    base: "Faenza",
  },
  alpine: {
    key: "ALP",
    chassis: "A526",
    powerUnit: MERCEDES_PU,
    base: "Enstone",
  },
  haas: {
    key: "HAA",
    chassis: "VF-26",
    powerUnit: FERRARI_PU,
    base: "Kannapolis",
  },
  audi: {
    key: "AUD",
    chassis: "R26",
    powerUnit: "Audi AFR 26 Hybrid",
    base: "Hinwil",
  },
  williams: {
    key: "WIL",
    chassis: "FW48",
    powerUnit: MERCEDES_PU,
    base: "Grove",
  },
  aston_martin: {
    key: "AST",
    chassis: "AMR26",
    powerUnit: "Honda RA626H",
    base: "Silverstone",
  },
  cadillac: {
    key: "CAD",
    chassis: "MAC-26",
    powerUnit: FERRARI_PU,
    base: "Fishers et Silverstone",
  },
};

export function carSpec(
  constructorId: string | null | undefined,
  seasonYear: number,
): CarSpec | null {
  if (!constructorId || seasonYear !== CAR_SEASON) return null;
  const id = constructorId === "racing_bulls" ? "rb" : constructorId;
  return Object.hasOwn(CAR_SPECS, id) ? CAR_SPECS[id]! : null;
}

/** Helmet and T-camera colour, to tell the two cars of a team apart. */
export const DRIVER_ACCENTS = ["#FFFFFF", "#E8FF3A"] as const;

export type EnginePartId = "ice" | "turbo" | "mguk" | "batt";

export type EnginePart = {
  id: EnginePartId;
  label: string;
  text: string;
  /** Position of the marker in the 3D scene. */
  point: readonly [number, number, number];
};

export const ENGINE_PARTS: readonly EnginePart[] = [
  {
    id: "ice",
    label: "V6 thermique 1,6 L",
    text: "Six cylindres en V et une limite d'environ 400 kW. Il brûle un carburant 100 % durable, obligatoire depuis 2026.",
    point: [0, 58, 84],
  },
  {
    id: "turbo",
    label: "Turbo unique",
    text: "Il comprime l'air admis grâce aux gaz d'échappement. Le MGU-H, qui le relançait électriquement, a disparu : le temps de réponse redevient un défi.",
    point: [0, 54, 138],
  },
  {
    id: "mguk",
    label: "Moteur électrique (MGU-K)",
    text: "Il passe de 120 à 350 kW, presque trois fois plus. Au freinage il devient générateur et recharge la batterie.",
    point: [-32, 14, 70],
  },
  {
    id: "batt",
    label: "Batterie",
    text: "Placée sous le réservoir, elle récupère environ 8,5 MJ par tour, presque le double d'avant.",
    point: [0, 32, 26],
  },
];
