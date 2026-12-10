/**
 * Static circuit media (F1 Media assets + facts) missing from Jolpica.
 * Keyed by the Jolpica `circuitId` already stored in `grands_prix`.
 */

const F1_MEDIA_BASE = "https://media.formula1.com/image/upload";

export type CircuitMedia = {
  /** F1 Media track asset suffix, e.g. `yasmarinacircuit`. */
  trackSlug: string;
  /** Circuit length in kilometres, as displayed by F1. */
  lengthKm: string;
  laps: number;
  firstGrandPrix: number;
  /** Official race lap record. */
  fastestLap: string;
};

const CIRCUITS: Record<string, CircuitMedia> = {
  albert_park: {
    trackSlug: "melbourne",
    lengthKm: "5.278",
    laps: 58,
    firstGrandPrix: 1996,
    fastestLap: "1:19.813",
  },
  shanghai: {
    trackSlug: "shanghai",
    lengthKm: "5.451",
    laps: 56,
    firstGrandPrix: 2004,
    fastestLap: "1:32.238",
  },
  suzuka: {
    trackSlug: "suzuka",
    lengthKm: "5.807",
    laps: 53,
    firstGrandPrix: 1987,
    fastestLap: "1:30.965",
  },
  miami: {
    trackSlug: "miami",
    lengthKm: "5.412",
    laps: 57,
    firstGrandPrix: 2022,
    fastestLap: "1:29.708",
  },
  villeneuve: {
    trackSlug: "montreal",
    lengthKm: "4.361",
    laps: 70,
    firstGrandPrix: 1978,
    fastestLap: "1:13.078",
  },
  monaco: {
    trackSlug: "montecarlo",
    lengthKm: "3.337",
    laps: 78,
    firstGrandPrix: 1950,
    fastestLap: "1:12.909",
  },
  catalunya: {
    trackSlug: "catalunya",
    lengthKm: "4.657",
    laps: 66,
    firstGrandPrix: 1991,
    fastestLap: "1:15.743",
  },
  red_bull_ring: {
    trackSlug: "spielberg",
    lengthKm: "4.326",
    laps: 71,
    firstGrandPrix: 1970,
    fastestLap: "1:07.924",
  },
  silverstone: {
    trackSlug: "silverstone",
    lengthKm: "5.891",
    laps: 52,
    firstGrandPrix: 1950,
    fastestLap: "1:27.097",
  },
  spa: {
    trackSlug: "spafrancorchamps",
    lengthKm: "7.004",
    laps: 44,
    firstGrandPrix: 1950,
    fastestLap: "1:44.701",
  },
  hungaroring: {
    trackSlug: "hungaroring",
    lengthKm: "4.381",
    laps: 70,
    firstGrandPrix: 1986,
    fastestLap: "1:16.627",
  },
  zandvoort: {
    trackSlug: "zandvoort",
    lengthKm: "4.259",
    laps: 72,
    firstGrandPrix: 1952,
    fastestLap: "1:11.097",
  },
  monza: {
    trackSlug: "monza",
    lengthKm: "5.793",
    laps: 53,
    firstGrandPrix: 1950,
    fastestLap: "1:20.901",
  },
  madring: {
    trackSlug: "madring",
    lengthKm: "5.414",
    laps: 57,
    firstGrandPrix: 2026,
    fastestLap: "1:35.587",
  },
  baku: {
    trackSlug: "baku",
    lengthKm: "6.003",
    laps: 51,
    firstGrandPrix: 2016,
    fastestLap: "1:43.009",
  },
  sepang: {
    trackSlug: "kualalumpur",
    lengthKm: "5.543",
    laps: 56,
    firstGrandPrix: 1999,
    fastestLap: "1:34.080",
  },
  marina_bay: {
    trackSlug: "singapore",
    lengthKm: "4.927",
    laps: 62,
    firstGrandPrix: 2008,
    fastestLap: "1:33.808",
  },
  americas: {
    trackSlug: "austin",
    lengthKm: "5.513",
    laps: 56,
    firstGrandPrix: 2012,
    fastestLap: "1:36.169",
  },
  rodriguez: {
    trackSlug: "mexicocity",
    lengthKm: "4.304",
    laps: 71,
    firstGrandPrix: 1963,
    fastestLap: "1:17.774",
  },
  interlagos: {
    trackSlug: "interlagos",
    lengthKm: "4.309",
    laps: 71,
    firstGrandPrix: 1973,
    fastestLap: "1:10.540",
  },
  vegas: {
    trackSlug: "lasvegas",
    lengthKm: "6.201",
    laps: 50,
    firstGrandPrix: 2023,
    fastestLap: "1:33.365",
  },
  losail: {
    trackSlug: "lusail",
    lengthKm: "5.419",
    laps: 57,
    firstGrandPrix: 2021,
    fastestLap: "1:22.384",
  },
  yas_marina: {
    trackSlug: "yasmarinacircuit",
    lengthKm: "5.281",
    laps: 58,
    firstGrandPrix: 2009,
    fastestLap: "1:25.637",
  },
};

export function circuitMediaFor(
  circuitId: string | null | undefined,
): CircuitMedia | null {
  if (!circuitId) return null;
  return CIRCUITS[circuitId] ?? null;
}

/** Detailed F1 track map (sectors, DRS zones). */
export function buildCircuitMapUrl(
  seasonYear: number,
  circuitId: string | null | undefined,
): string | null {
  const media = circuitMediaFor(circuitId);
  if (!media) return null;
  return `${F1_MEDIA_BASE}/f_auto/q_auto/common/f1/${seasonYear}/track/${seasonYear}track${media.trackSlug}detailed.webp`;
}
