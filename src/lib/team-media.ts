/**
 * F1 media team identifiers.
 *
 * Keyed by the team names stored in our database (Jolpica/OpenF1 wording),
 * with a few historical aliases. Used by driver portraits (team folder) and
 * constructor logos.
 */

const F1_MEDIA_BASE = "https://media.formula1.com/image/upload";

const TEAM_SLUGS: Record<string, string> = {
  mclaren: "mclaren",
  "red bull": "redbullracing",
  "red bull racing": "redbullracing",
  ferrari: "ferrari",
  mercedes: "mercedes",
  "aston martin": "astonmartin",
  alpine: "alpine",
  williams: "williams",
  "racing bulls": "racingbulls",
  "rb f1 team": "racingbulls",
  rb: "racingbulls",
  "haas f1 team": "haas",
  haas: "haas",
  audi: "audi",
  "kick sauber": "kicksauber",
  sauber: "kicksauber",
  "alfa romeo": "alfaromeo",
  cadillac: "cadillac",
};

export function teamMediaSlug(teamName: string): string | null {
  const key = teamName.trim().toLowerCase().replace(/\s+/g, " ");
  return TEAM_SLUGS[key] ?? null;
}

/** Official white team logo, meant for the app's dark surfaces. */
export function buildTeamLogoUrl(
  seasonYear: number,
  teamName: string,
): string | null {
  const slug = teamMediaSlug(teamName);
  if (!slug) return null;
  return `${F1_MEDIA_BASE}/c_fit,h_64/q_auto/common/f1/${seasonYear}/${slug}/${seasonYear}${slug}logowhite.webp`;
}
