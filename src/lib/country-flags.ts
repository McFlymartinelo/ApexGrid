/**
 * Country name → ISO 3166-1 alpha-2 → regional-indicator flag emoji.
 * Accepts the French names stored by the sync and English aliases.
 */

const ISO_BY_COUNTRY: Record<string, string> = {
  // 2026 calendar
  australie: "AU",
  australia: "AU",
  chine: "CN",
  china: "CN",
  japon: "JP",
  japan: "JP",
  "etats-unis": "US",
  "united states": "US",
  usa: "US",
  canada: "CA",
  monaco: "MC",
  espagne: "ES",
  spain: "ES",
  autriche: "AT",
  austria: "AT",
  "royaume-uni": "GB",
  "united kingdom": "GB",
  uk: "GB",
  "great britain": "GB",
  belgique: "BE",
  belgium: "BE",
  hongrie: "HU",
  hungary: "HU",
  "pays-bas": "NL",
  netherlands: "NL",
  italie: "IT",
  italy: "IT",
  azerbaidjan: "AZ",
  azerbaijan: "AZ",
  malaisie: "MY",
  malaysia: "MY",
  singapour: "SG",
  singapore: "SG",
  mexique: "MX",
  mexico: "MX",
  bresil: "BR",
  brazil: "BR",
  qatar: "QA",
  "emirats arabes unis": "AE",
  "united arab emirates": "AE",
  uae: "AE",
  // Other F1 host countries
  bahrein: "BH",
  bahrain: "BH",
  "arabie saoudite": "SA",
  "saudi arabia": "SA",
  "coree du sud": "KR",
  "south korea": "KR",
  turquie: "TR",
  turkey: "TR",
  russie: "RU",
  russia: "RU",
  portugal: "PT",
  allemagne: "DE",
  germany: "DE",
  suisse: "CH",
  switzerland: "CH",
  inde: "IN",
  india: "IN",
  "afrique du sud": "ZA",
  "south africa": "ZA",
  argentine: "AR",
  argentina: "AR",
  chili: "CL",
  chile: "CL",
  colombie: "CO",
  colombia: "CO",
  "nouvelle-zelande": "NZ",
  "new zealand": "NZ",
  suede: "SE",
  sweden: "SE",
  finlande: "FI",
  finland: "FI",
};

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function countryFlag(country: string): string {
  const iso = countryIso(country);
  if (!iso) return "🏁";
  return iso.replace(/./g, (letter) =>
    String.fromCodePoint(127397 + letter.charCodeAt(0)),
  );
}

/** ISO 3166-1 alpha-2 code for a country name, or null when unknown. */
export function countryIso(country: string): string | null {
  return ISO_BY_COUNTRY[normalize(country)] ?? null;
}
