/**
 * Static F1 metadata missing from Jolpica (documented in
 * docs/jolpica-notes.md): circuit timezones and constructor colours/names.
 */

const CIRCUIT_TIMEZONES: Record<string, string> = {
  albert_park: "Australia/Melbourne",
  shanghai: "Asia/Shanghai",
  suzuka: "Asia/Tokyo",
  bahrain: "Asia/Bahrain",
  jeddah: "Asia/Riyadh",
  miami: "America/New_York",
  imola: "Europe/Rome",
  monaco: "Europe/Monaco",
  villeneuve: "America/Toronto",
  catalunya: "Europe/Madrid",
  madring: "Europe/Madrid",
  red_bull_ring: "Europe/Vienna",
  silverstone: "Europe/London",
  spa: "Europe/Brussels",
  hungaroring: "Europe/Budapest",
  zandvoort: "Europe/Amsterdam",
  monza: "Europe/Rome",
  sepang: "Asia/Kuala_Lumpur",
  baku: "Asia/Baku",
  marina_bay: "Asia/Singapore",
  americas: "America/Chicago",
  rodriguez: "America/Mexico_City",
  interlagos: "America/Sao_Paulo",
  vegas: "America/Los_Angeles",
  losail: "Asia/Qatar",
  yas_marina: "Asia/Dubai",
};

const COUNTRY_TIMEZONES: Record<string, string> = {
  Australia: "Australia/Melbourne",
  China: "Asia/Shanghai",
  Japan: "Asia/Tokyo",
  Bahrain: "Asia/Bahrain",
  "Saudi Arabia": "Asia/Riyadh",
  USA: "America/New_York",
  Italy: "Europe/Rome",
  Canada: "America/Toronto",
  Monaco: "Europe/Monaco",
  Spain: "Europe/Madrid",
  Austria: "Europe/Vienna",
  UK: "Europe/London",
  Belgium: "Europe/Brussels",
  Hungary: "Europe/Budapest",
  Netherlands: "Europe/Amsterdam",
  Azerbaijan: "Asia/Baku",
  Singapore: "Asia/Singapore",
  Malaysia: "Asia/Kuala_Lumpur",
  Mexico: "America/Mexico_City",
  Brazil: "America/Sao_Paulo",
  Qatar: "Asia/Qatar",
  UAE: "Asia/Dubai",
};

export function timezoneForCircuit(
  circuitId: string,
  country: string | undefined,
): string {
  return (
    CIRCUIT_TIMEZONES[circuitId] ??
    (country ? COUNTRY_TIMEZONES[country] : undefined) ??
    "UTC"
  );
}

type ConstructorMeta = { name: string; color: string };

const CONSTRUCTORS: Record<string, ConstructorMeta> = {
  red_bull: { name: "Red Bull Racing", color: "#3671C6" },
  ferrari: { name: "Ferrari", color: "#E8002D" },
  mercedes: { name: "Mercedes", color: "#27F4D2" },
  mclaren: { name: "McLaren", color: "#FF8000" },
  aston_martin: { name: "Aston Martin", color: "#229971" },
  alpine: { name: "Alpine", color: "#0093CC" },
  williams: { name: "Williams", color: "#64C4FF" },
  rb: { name: "Racing Bulls", color: "#6692FF" },
  racing_bulls: { name: "Racing Bulls", color: "#6692FF" },
  sauber: { name: "Sauber", color: "#52E252" },
  audi: { name: "Audi", color: "#F50537" },
  haas: { name: "Haas F1 Team", color: "#B6BABD" },
  cadillac: { name: "Cadillac", color: "#B08D57" },
  // Historical identities kept so a career/history table never falls back to
  // the neutral grey for a team that simply changed its name.
  alphatauri: { name: "AlphaTauri", color: "#5E8FAA" },
  alfa: { name: "Alfa Romeo", color: "#B12039" },
  bmw_sauber: { name: "BMW Sauber", color: "#293D8B" },
  brawn: { name: "Brawn", color: "#B9FF3D" },
  force_india: { name: "Force India", color: "#F596C8" },
  racing_point: { name: "Racing Point", color: "#F596C8" },
  renault: { name: "Renault", color: "#FFD800" },
  toro_rosso: { name: "Toro Rosso", color: "#469BFF" },
};

export function constructorMeta(
  constructorId: string | undefined,
  fallbackName: string,
): ConstructorMeta {
  if (constructorId && CONSTRUCTORS[constructorId]) {
    return CONSTRUCTORS[constructorId];
  }
  return { name: fallbackName || "Indépendant", color: "#94A3B8" };
}

/**
 * Normalised team names (as stored in `constructor_standings`) mapped back to
 * their Jolpica constructor id, so the Season view can open a team history.
 */
const CONSTRUCTOR_IDS_BY_NAME: Record<string, string> = {
  "Aston Martin": "aston_martin",
  Alpine: "alpine",
  Audi: "audi",
  Cadillac: "cadillac",
  Ferrari: "ferrari",
  "Haas F1 Team": "haas",
  Haas: "haas",
  McLaren: "mclaren",
  Mercedes: "mercedes",
  "Racing Bulls": "rb",
  "RB F1 Team": "rb",
  AlphaTauri: "alphatauri",
  "Red Bull Racing": "red_bull",
  "Red Bull": "red_bull",
  Sauber: "sauber",
  "Kick Sauber": "sauber",
  "Toro Rosso": "toro_rosso",
  Williams: "williams",
  Renault: "renault",
  "Racing Point": "racing_point",
  "Force India": "force_india",
  "Alfa Romeo": "alfa",
  "BMW Sauber": "bmw_sauber",
  Brawn: "brawn",
  Toyota: "toyota",
  Honda: "honda",
  "Lotus F1": "lotus_f1",
  Marussia: "marussia",
  Manor: "manor",
  Caterham: "caterham",
};

export function constructorIdForTeamName(
  teamName: string | null | undefined,
): string | null {
  if (!teamName) return null;
  return CONSTRUCTOR_IDS_BY_NAME[teamName] ?? null;
}

type ConstructorLineageEntry = { constructorId: string; fromYear: number };

/**
 * A constructor card covers the team's whole lineage, not only the current
 * Jolpica id: Toro Rosso → AlphaTauri → RB, Renault → Alpine, Force India →
 * Racing Point → Aston Martin, Sauber → BMW/Alfa → Audi. `fromYear` keeps
 * unrelated early entries sharing an id (e.g. the 1950 Alfa Romeo) out.
 */
const CONSTRUCTOR_LINEAGE: Record<string, readonly ConstructorLineageEntry[]> = {
  red_bull: [{ constructorId: "red_bull", fromYear: 2005 }],
  ferrari: [{ constructorId: "ferrari", fromYear: 1950 }],
  mercedes: [{ constructorId: "mercedes", fromYear: 1954 }],
  mclaren: [{ constructorId: "mclaren", fromYear: 1966 }],
  williams: [{ constructorId: "williams", fromYear: 1978 }],
  haas: [{ constructorId: "haas", fromYear: 2016 }],
  cadillac: [{ constructorId: "cadillac", fromYear: 2026 }],
  aston_martin: [
    { constructorId: "force_india", fromYear: 2008 },
    { constructorId: "racing_point", fromYear: 2019 },
    { constructorId: "aston_martin", fromYear: 2021 },
  ],
  alpine: [
    { constructorId: "renault", fromYear: 2002 },
    { constructorId: "alpine", fromYear: 2021 },
  ],
  rb: [
    { constructorId: "toro_rosso", fromYear: 2006 },
    { constructorId: "alphatauri", fromYear: 2020 },
    { constructorId: "rb", fromYear: 2024 },
  ],
  sauber: [
    { constructorId: "sauber", fromYear: 1993 },
    { constructorId: "bmw_sauber", fromYear: 2006 },
    { constructorId: "alfa", fromYear: 2019 },
  ],
  audi: [
    { constructorId: "sauber", fromYear: 1993 },
    { constructorId: "bmw_sauber", fromYear: 2006 },
    { constructorId: "alfa", fromYear: 2019 },
    { constructorId: "audi", fromYear: 2026 },
  ],
};

const LINEAGE_ALIASES: Record<string, string> = {
  racing_bulls: "rb",
  toro_rosso: "rb",
  kick_sauber: "sauber",
};

export function constructorLineage(
  constructorId: string,
): readonly ConstructorLineageEntry[] {
  const canonical = LINEAGE_ALIASES[constructorId] ?? constructorId;
  return (
    CONSTRUCTOR_LINEAGE[canonical] ?? [
      { constructorId, fromYear: 1950 },
    ]
  );
}

const RACE_NAMES_FR: Record<string, string> = {
  "Australian Grand Prix": "Grand Prix d'Australie",
  "Chinese Grand Prix": "Grand Prix de Chine",
  "Japanese Grand Prix": "Grand Prix du Japon",
  "Miami Grand Prix": "Grand Prix de Miami",
  "Canadian Grand Prix": "Grand Prix du Canada",
  "Monaco Grand Prix": "Grand Prix de Monaco",
  "Barcelona Grand Prix": "Grand Prix de Barcelone",
  "Austrian Grand Prix": "Grand Prix d'Autriche",
  "British Grand Prix": "Grand Prix de Grande-Bretagne",
  "Belgian Grand Prix": "Grand Prix de Belgique",
  "Hungarian Grand Prix": "Grand Prix de Hongrie",
  "Dutch Grand Prix": "Grand Prix des Pays-Bas",
  "Italian Grand Prix": "Grand Prix d'Italie",
  "Spanish Grand Prix": "Grand Prix d'Espagne",
  "Azerbaijan Grand Prix": "Grand Prix d'Azerbaïdjan",
  "Bahrain Grand Prix in Malaysia": "Grand Prix de Malaisie",
  "Singapore Grand Prix": "Grand Prix de Singapour",
  "United States Grand Prix": "Grand Prix des États-Unis",
  "Mexico City Grand Prix": "Grand Prix de Mexico",
  "Brazilian Grand Prix": "Grand Prix du Brésil",
  "Las Vegas Grand Prix": "Grand Prix de Las Vegas",
  "Qatar Grand Prix": "Grand Prix du Qatar",
  "Abu Dhabi Grand Prix": "Grand Prix d'Abou Dabi",
};

const COUNTRIES_FR: Record<string, string> = {
  Australia: "Australie",
  Austria: "Autriche",
  Azerbaijan: "Azerbaïdjan",
  Belgium: "Belgique",
  Brazil: "Brésil",
  Canada: "Canada",
  China: "Chine",
  Hungary: "Hongrie",
  Italy: "Italie",
  Japan: "Japon",
  Malaysia: "Malaisie",
  Mexico: "Mexique",
  Monaco: "Monaco",
  Netherlands: "Pays-Bas",
  Qatar: "Qatar",
  Singapore: "Singapour",
  Spain: "Espagne",
  UAE: "Émirats arabes unis",
  UK: "Royaume-Uni",
  USA: "États-Unis",
};

export function localizeRaceName(name: string): string {
  return RACE_NAMES_FR[name] ?? name;
}

export function localizeCountry(country: string): string {
  return COUNTRIES_FR[country] ?? country;
}
