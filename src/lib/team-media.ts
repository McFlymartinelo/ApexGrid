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

/**
 * Free-licensed logos of defunct teams (Wikimedia Commons). F1 media only
 * publishes the white logos of the current grid, so these fill the historical
 * gaps. Drawn on a light tile by `TeamLogo` so dark wordmarks stay readable.
 */
const HISTORICAL_TEAM_LOGOS: Record<string, string> = {
  renault:
    "https://upload.wikimedia.org/wikipedia/commons/2/2d/Logo_Renault_Sport_F1.png",
  brawn:
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/24/Brawn_GP_logo.svg/330px-Brawn_GP_logo.svg.png",
  "brawn gp":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/24/Brawn_GP_logo.svg/330px-Brawn_GP_logo.svg.png",
  "bmw sauber":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8e/BMW_Sauber_Logo.svg/330px-BMW_Sauber_Logo.svg.png",
  "alfa romeo":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/11/AlfaRomeoF1Stake.svg/330px-AlfaRomeoF1Stake.svg.png",
  "racing point":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/48/BWT_Racing_Point_Logo.svg/330px-BWT_Racing_Point_Logo.svg.png",
};

export function historicalTeamLogoUrl(teamName: string): string | null {
  const key = teamName.trim().toLowerCase().replace(/\s+/g, " ");
  return HISTORICAL_TEAM_LOGOS[key] ?? null;
}
