/**
 * Jolpica stores a driver's nationality as an English demonym ("Dutch",
 * "Monegasque", …). The UI needs a French label and a flag, so this module
 * keeps the mapping in one place instead of hard-coding it in components.
 */

type NationalityMeta = { fr: string; iso: string };

const NATIONALITIES: Record<string, NationalityMeta> = {
  american: { fr: "États-Unis", iso: "US" },
  argentine: { fr: "Argentine", iso: "AR" },
  argentinian: { fr: "Argentine", iso: "AR" },
  australian: { fr: "Australie", iso: "AU" },
  austrian: { fr: "Autriche", iso: "AT" },
  belgian: { fr: "Belgique", iso: "BE" },
  brazilian: { fr: "Brésil", iso: "BR" },
  british: { fr: "Royaume-Uni", iso: "GB" },
  canadian: { fr: "Canada", iso: "CA" },
  chilean: { fr: "Chili", iso: "CL" },
  chinese: { fr: "Chine", iso: "CN" },
  colombian: { fr: "Colombie", iso: "CO" },
  czech: { fr: "Tchéquie", iso: "CZ" },
  danish: { fr: "Danemark", iso: "DK" },
  dutch: { fr: "Pays-Bas", iso: "NL" },
  "east german": { fr: "Allemagne de l'Est", iso: "DE" },
  ecuadorian: { fr: "Équateur", iso: "EC" },
  finnish: { fr: "Finlande", iso: "FI" },
  french: { fr: "France", iso: "FR" },
  german: { fr: "Allemagne", iso: "DE" },
  hungarian: { fr: "Hongrie", iso: "HU" },
  indian: { fr: "Inde", iso: "IN" },
  indonesian: { fr: "Indonésie", iso: "ID" },
  irish: { fr: "Irlande", iso: "IE" },
  italian: { fr: "Italie", iso: "IT" },
  japanese: { fr: "Japon", iso: "JP" },
  liechtensteiner: { fr: "Liechtenstein", iso: "LI" },
  malaysian: { fr: "Malaisie", iso: "MY" },
  mexican: { fr: "Mexique", iso: "MX" },
  monegasque: { fr: "Monaco", iso: "MC" },
  "new zealander": { fr: "Nouvelle-Zélande", iso: "NZ" },
  "new zealand": { fr: "Nouvelle-Zélande", iso: "NZ" },
  polish: { fr: "Pologne", iso: "PL" },
  portuguese: { fr: "Portugal", iso: "PT" },
  rhodesian: { fr: "Rhodésie", iso: "ZW" },
  russian: { fr: "Russie", iso: "RU" },
  "south african": { fr: "Afrique du Sud", iso: "ZA" },
  spanish: { fr: "Espagne", iso: "ES" },
  swedish: { fr: "Suède", iso: "SE" },
  swiss: { fr: "Suisse", iso: "CH" },
  thai: { fr: "Thaïlande", iso: "TH" },
  uruguayan: { fr: "Uruguay", iso: "UY" },
  venezuelan: { fr: "Venezuela", iso: "VE" },
};

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function isoToFlag(iso: string): string {
  return iso.replace(/./g, (letter) =>
    String.fromCodePoint(127397 + letter.charCodeAt(0)),
  );
}

/** French country label; falls back to the raw Jolpica value. */
export function driverNationalityLabel(
  nationality: string | null | undefined,
): string | null {
  if (!nationality?.trim()) return null;
  return NATIONALITIES[normalize(nationality)]?.fr ?? nationality;
}

/** Regional-indicator flag, or `null` when the nationality is unknown. */
export function driverNationalityFlag(
  nationality: string | null | undefined,
): string | null {
  if (!nationality?.trim()) return null;
  const iso = NATIONALITIES[normalize(nationality)]?.iso;
  return iso ? isoToFlag(iso) : null;
}

/** ISO 3166-1 alpha-2 code, useful for avatars/alt text. */
export function driverNationalityIso(
  nationality: string | null | undefined,
): string | null {
  if (!nationality?.trim()) return null;
  return NATIONALITIES[normalize(nationality)]?.iso ?? null;
}
